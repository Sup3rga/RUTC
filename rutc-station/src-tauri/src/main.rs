// RUTC Station : poste du participant.
// Une fenêtre, deux webviews : Monkeytype (en haut) et la barre de contrôle (en bas, page locale `ui/`).
// Liaison au bureau : adresse IP de l'ordinateur central + port (8787 par défaut) ; le code d'accès « station » est fixe et connu
// uniquement d'ici et de l'application bureau (il ne donne droit qu'aux commandes « station… »).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::webview::WebviewBuilder;
use tauri::window::WindowBuilder;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewUrl, WindowEvent};

/// Code d'accès des postes. À garder identique à STATION_TOKEN dans rutc-new/src-tauri/remote-server/src/lib.rs.
const STATION_TOKEN: &str = "e52bcda20dce7abfcb7ae3123514bf3c";
const DEFAULT_PORT: u16 = 8787;
const BAR_HEIGHT: f64 = 96.0;
const MONKEYTYPE_URL: &str = "https://monkeytype.com";
const PROBE_JS: &str = include_str!("probe.js");

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct Config {
  /// Adresse IP (ou nom) de l'ordinateur central.
  #[serde(default)]
  ip: String,
  #[serde(default)]
  port: u16,
  /// Identité de ce poste (places réservées côté bureau).
  #[serde(default)]
  client_id: String,
}

impl Config {
  fn port(&self) -> u16 { if self.port == 0 { DEFAULT_PORT } else { self.port } }
  fn base(&self) -> String { format!("http://{}:{}", self.ip, self.port()) }
}

#[derive(Clone)]
struct Current {
  match_id: String,
  competition_id: String,
  side: String,
  name: String,
}

struct Station {
  path: PathBuf,
  cfg: Mutex<Config>,
  current: Mutex<Option<Current>>,
  /// true : la barre occupe toute la fenêtre (choix du nom, attente, compte à rebours) et Monkeytype est masqué.
  fullscreen: Mutex<bool>,
  /// Décalage d'horloge « heure du bureau − heure de ce poste » (ms), mesuré à chaque lecture de l'état (en-tête `x-server-time`).
  offset: Mutex<Option<f64>>,
  /// Inscription à la salle d'attente des matchs amicaux : (id de la compétition, nom complet). Renouvelée par le signe de vie.
  friendly: Mutex<Option<(String, String)>>,
}

/* ------------------------------ réseau (bloquant, exécuté hors du fil principal) ------------------------------ */

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
  tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

fn map_status(e: ureq::Error) -> String {
  match e {
    ureq::Error::Status(401, _) | ureq::Error::Status(403, _) => "Accès refusé par l’ordinateur central.".into(),
    ureq::Error::Status(503, _) => "L’application de bureau n’est pas prête.".into(),
    ureq::Error::Status(code, _) => format!("Erreur du serveur ({code})."),
    other => format!("Ordinateur central injoignable : {other}"),
  }
}

fn now_ms() -> f64 {
  SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

/// Lit la réponse du bureau comme du JSON. Si ce n'est pas du JSON (page d'un filtre réseau, autre programme sur ce port,
/// réponse vide), l'erreur dit exactement ce qui a été reçu au lieu d'un message technique incompréhensible.
fn read_json(resp: ureq::Response, cfg: &Config) -> Result<Value, String> {
  let status = resp.status();
  let ctype = resp.content_type().to_string();
  let body = resp.into_string().map_err(|e| format!("Lecture de la réponse de {} impossible : {e}", cfg.base()))?;
  serde_json::from_str::<Value>(&body).map_err(|_| {
    let text = body.trim();
    if text.is_empty() {
      format!("Réponse vide de {} (HTTP {status}). Ce n’est pas le Manager : vérifiez l’IP et le port affichés dans « Saisie mobile ».", cfg.base())
    } else {
      let extract: String = text.chars().take(80).collect::<String>().replace(['\n', '\r'], " ");
      format!("Réponse inattendue de {} (HTTP {status}, {ctype}) : « {extract} ». Ce n’est pas le Manager : mauvais port, ou un filtre du réseau intercepte la connexion.", cfg.base())
    }
  })
}

/// Lit l'instantané. Retourne aussi, si le bureau l'indique, le décalage d'horloge (ms) et la durée aller-retour (ms) :
/// décalage = heure du bureau − milieu de l'échange. Les heures absolues du minuteur (`endAt`, `prepAt`) ne périment jamais,
/// contrairement aux secondes restantes figées à la publication de l'instantané.
fn get_state_timed(cfg: &Config) -> Result<(Value, Option<(f64, f64)>), String> {
  if cfg.ip.is_empty() { return Err("Adresse de l’ordinateur central non configurée.".into()); }
  let url = format!("{}/api/state?t={}", cfg.base(), STATION_TOKEN);
  let t0 = now_ms();
  let resp = ureq::get(&url).timeout(Duration::from_secs(5)).call().map_err(map_status)?;
  let t1 = now_ms();
  let server = resp.header("x-server-time").and_then(|h| h.trim().parse::<f64>().ok());
  let value = read_json(resp, cfg)?;
  Ok((value, server.map(|s| (s - (t0 + t1) / 2.0, t1 - t0))))
}

fn get_state(cfg: &Config) -> Result<Value, String> {
  get_state_timed(cfg).map(|(state, _)| state)
}

fn post_command(cfg: &Config, body: &Value) -> Result<(), String> {
  if cfg.ip.is_empty() { return Err("Adresse de l’ordinateur central non configurée.".into()); }
  let url = format!("{}/api/command?t={}", cfg.base(), STATION_TOKEN);
  ureq::post(&url).timeout(Duration::from_secs(5)).send_json(body.clone()).map_err(map_status)?;
  Ok(())
}

fn command(cfg: &Config, cur: &Current, kind: &str) -> Value {
  json!({
    "type": kind,
    "matchId": cur.match_id,
    "competitionId": cur.competition_id,
    "clientId": cfg.client_id,
    "clientName": cur.name.chars().take(40).collect::<String>(),
    "side": cur.side,
  })
}

fn find_match<'a>(state: &'a Value, id: &str) -> Option<&'a Value> {
  state["matches"].as_array()?.iter().find(|m| m["id"] == id)
}

/// Cases de score d'un côté : 3 scores de la partie 1, puis le score de la partie 2.
fn slots(m: &Value, side: &str) -> Vec<Option<f64>> {
  let s = &m[if side == "B" { "b" } else { "a" }];
  let mut list: Vec<Option<f64>> = s["p1"].as_array().map(|a| a.iter().map(|x| x.as_f64()).collect()).unwrap_or_default();
  list.push(s["p2"].as_f64());
  list
}

/// Issue du match pour ce côté, d'après `result` publié par le Manager ("A", "B" ou "draw").
fn match_result(m: &Value, side: &str) -> Value {
  if m["done"] != true { return Value::Null; }
  match m["result"].as_str() {
    Some("draw") => json!("draw"),
    Some(winner) => json!(if winner == side { "win" } else { "lose" }),
    None => json!("draw"),
  }
}

fn seat_is_mine(m: &Value, side: &str, me: &str) -> bool {
  m["seats"][side]["clientId"] == me
}

/* ------------------------------ configuration ------------------------------ */

fn save(station: &Station) -> Result<(), String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let text = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
  std::fs::write(&station.path, text).map_err(|e| e.to_string())
}

fn load(app: &AppHandle) -> Result<Station, String> {
  let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let path = dir.join("station.json");
  let mut cfg: Config = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
  if cfg.client_id.len() < 8 {
    let mut bytes = [0u8; 8];
    getrandom::getrandom(&mut bytes).map_err(|e| e.to_string())?;
    cfg.client_id = bytes.iter().map(|b| format!("{b:02x}")).collect();
  }
  let station = Station { path, cfg: Mutex::new(cfg), current: Mutex::new(None), fullscreen: Mutex::new(true), offset: Mutex::new(None), friendly: Mutex::new(None) };
  save(&station)?;
  Ok(station)
}

/* ------------------------------ disposition : Monkeytype en haut, barre en bas ------------------------------ */

/// `fullscreen` : la barre occupe toute la fenêtre, Monkeytype est réduit à 1 px.
/// Sinon : Monkeytype en haut, barre de contrôle de 96 px en bas.
fn layout(app: &AppHandle, fullscreen: bool) {
  let Some(window) = app.get_window("main") else { return };
  let scale = window.scale_factor().unwrap_or(1.0);
  let Ok(size) = window.inner_size() else { return };
  let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);
  let bar_h = BAR_HEIGHT.min(h);
  if let Some(bar) = app.get_webview("bar") {
    if fullscreen {
      let _ = bar.set_position(LogicalPosition::new(0.0, 0.0));
      let _ = bar.set_size(LogicalSize::new(w, h));
    } else {
      let _ = bar.set_position(LogicalPosition::new(0.0, h - bar_h));
      let _ = bar.set_size(LogicalSize::new(w, bar_h));
    }
  }
  if let Some(mt) = app.get_webview("mt") {
    if fullscreen {
      let _ = mt.set_position(LogicalPosition::new((w - 1.0).max(0.0), (h - 1.0).max(0.0)));
      let _ = mt.set_size(LogicalSize::new(1.0, 1.0));
    } else {
      let _ = mt.set_position(LogicalPosition::new(0.0, 0.0));
      let _ = mt.set_size(LogicalSize::new(w, (h - bar_h).max(1.0)));
    }
  }
}

/* ------------------------------ commandes (page locale) ------------------------------ */

#[tauri::command]
fn config(station: State<'_, Station>) -> Value {
  let cfg = station.cfg.lock().unwrap();
  json!({ "configured": !cfg.ip.is_empty(), "ip": cfg.ip, "port": cfg.port() })
}

/// Adresse de l'ordinateur central : seulement l'IP (ou le nom) et le port (8787 par défaut).
#[tauri::command]
fn set_server(station: State<'_, Station>, ip: String, port: Option<u16>) -> Result<(), String> {
  let mut host = ip.trim().trim_start_matches("http://").trim_start_matches("https://");
  host = host.split('/').next().unwrap_or("");
  let mut port = port.unwrap_or(0);
  if let Some((h, p)) = host.split_once(':') {
    if port == 0 { port = p.parse().map_err(|_| "Port invalide.")?; }
    host = h;
  }
  if host.is_empty() || host.contains(char::is_whitespace) { return Err("Adresse invalide.".into()); }
  {
    let mut cfg = station.cfg.lock().unwrap();
    cfg.ip = host.to_string();
    cfg.port = if port == 0 { DEFAULT_PORT } else { port };
  }
  save(&station)
}

/// Participants du jour : chaque côté (A/B) des matchs ouverts à la saisie. `taken` : nom déjà choisi par un autre poste.
#[tauri::command]
async fn participants(station: State<'_, Station>) -> Result<Vec<Value>, String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let me = cfg.client_id.clone();
  let state = blocking(move || get_state(&cfg)).await?;
  let competition_id = state["competitionId"].as_str().unwrap_or("").to_string();
  let mut out = vec![];
  for m in state["matches"].as_array().cloned().unwrap_or_default() {
    if m["done"] == true || m["playable"] != true { continue; }
    for side in ["A", "B"] {
      let s = &m[if side == "A" { "a" } else { "b" }];
      let name = s["name"].as_str().unwrap_or("").trim().to_string();
      if name.is_empty() || s["forfeit"] == true { continue; }
      let seat = &m["seats"][side];
      let taken = seat.is_object() && seat["clientId"] != me.as_str();
      out.push(json!({
        "matchId": m["id"], "competitionId": competition_id, "side": side, "name": name,
        "title": m["title"], "time": m["time"], "taken": taken, "friendly": m["friendly"] == true,
      }));
    }
  }
  Ok(out)
}

/// Le participant choisit son nom : la place est réservée sur le bureau (premier arrivé, premier servi).
#[tauri::command]
async fn seat(app: AppHandle, station: State<'_, Station>, match_id: String, competition_id: String, side: String, name: String) -> Result<(), String> {
  if side != "A" && side != "B" { return Err("Côté invalide.".into()); }
  let cur = Current { match_id, competition_id, side, name };
  let cfg = station.cfg.lock().unwrap().clone();
  let (cfg2, cur2) = (cfg.clone(), cur.clone());
  blocking(move || {
    post_command(&cfg2, &command(&cfg2, &cur2, "stationSeat"))?;
    // Le bureau applique la commande de façon asynchrone : on vérifie que la place est bien à nous.
    for _ in 0..8 {
      std::thread::sleep(Duration::from_millis(250));
      let state = get_state(&cfg2)?;
      if let Some(m) = find_match(&state, &cur2.match_id) {
        if seat_is_mine(m, &cur2.side, &cfg2.client_id) { return Ok(()); }
      }
    }
    Err("Ce nom a déjà été choisi par un autre participant, ou le match n’est plus ouvert.".to_string())
  })
  .await?;
  *station.current.lock().unwrap() = Some(cur);
  *station.friendly.lock().unwrap() = None; // un joueur installé sur un match n'est plus dans la salle d'attente
  *station.offset.lock().unwrap() = None;
  *station.fullscreen.lock().unwrap() = true;
  layout(&app, true);
  Ok(())
}

/// Retour à la liste des noms (libère la place si la partie n'a pas commencé ; sinon le bureau refuse).
#[tauri::command]
async fn leave(app: AppHandle, station: State<'_, Station>) -> Result<(), String> {
  let cur = station.current.lock().unwrap().take();
  *station.fullscreen.lock().unwrap() = true;
  layout(&app, true);
  if let Some(cur) = cur {
    let cfg = station.cfg.lock().unwrap().clone();
    let cmd = command(&cfg, &cur, "stationUnseat");
    let _ = blocking(move || post_command(&cfg, &cmd)).await;
  }
  Ok(())
}

/// Bascule l'affichage : "full" (barre plein écran) ou "play" (Monkeytype + barre en bas).
#[tauri::command]
fn set_view(app: AppHandle, station: State<'_, Station>, mode: String) {
  let full = mode != "play";
  *station.fullscreen.lock().unwrap() = full;
  layout(&app, full);
}

/// État du participant : adversaire, lancement, minuteur, compteur.
#[tauri::command]
async fn status(station: State<'_, Station>) -> Result<Value, String> {
  let cur = station.current.lock().unwrap().clone().ok_or("Aucun participant choisi.")?;
  let cfg = station.cfg.lock().unwrap().clone();
  let me = cfg.client_id.clone();
  let (state, clock) = blocking(move || get_state_timed(&cfg)).await?;
  // Décalage d'horloge : on garde 80 % de l'ancienne valeur (lissage) et on ignore les échanges lents (imprécis).
  let offset = {
    let mut stored = station.offset.lock().unwrap();
    if let Some((measured, rtt)) = clock {
      if rtt < 800.0 {
        *stored = Some(match *stored { Some(old) if (measured - old).abs() < 2000.0 => old * 0.8 + measured * 0.2, _ => measured });
      }
    }
    *stored
  };
  let m = find_match(&state, &cur.match_id).ok_or("Match introuvable (journée terminée ou compétition changée).")?;
  let (own, other) = if cur.side == "B" { ("b", "A") } else { ("a", "B") };
  let other_key = if cur.side == "B" { "a" } else { "b" };
  let list = slots(m, &cur.side);
  let p1_total = list.len() - 1;
  let started = m["started"] == true;
  let _ = own;
  Ok(json!({
    "name": cur.name,
    "opponentName": m[other_key]["name"],
    "needsOpponent": m[other_key]["forfeit"] != true,
    "opponentReady": m["seats"][other].is_object(),
    "seated": seat_is_mine(m, &cur.side, &me),
    "started": started,
    "canChange": !started,
    "done": m["done"] == true,
    // Issue du match (jamais de totaux) : "win", "lose" ou "draw" du point de vue de ce poste ; null tant que le match n'est pas terminé.
    "result": match_result(m, &cur.side),
    "friendly": m["friendly"] == true,
    "timer": m["timer"],
    "clockOffset": offset,
    "p1Filled": list[..p1_total].iter().filter(|x| x.is_some()).count(),
    "p1Total": p1_total,
    "p2Filled": list[p1_total].is_some(),
    "sessionSeconds": m["sessionSeconds"].as_u64().unwrap_or(0),
  }))
}

/* ------------------------------ matchs amicaux (salle d'attente) ------------------------------ */

/// Commande hors match (salle d'attente des matchs amicaux).
fn friendly_command(cfg: &Config, competition_id: &str, kind: &str, name: &str) -> Value {
  json!({
    "type": kind,
    "competitionId": competition_id,
    "clientId": cfg.client_id,
    "clientName": name.chars().take(40).collect::<String>(),
  })
}

/// État des matchs amicaux vu par ce poste : option activée, inscription, joueurs en attente, invitations reçues / envoyées,
/// et le match déjà créé pour nous (le cas échéant). Le renouvellement de l'inscription est fait par le signe de vie.
#[tauri::command]
async fn friendly_state(station: State<'_, Station>) -> Result<Value, String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let me = cfg.client_id.clone();
  let state = blocking(move || get_state(&cfg)).await?;
  let competition_id = state["competitionId"].as_str().unwrap_or("").to_string();
  let friendly = &state["friendly"];
  let enabled = friendly["enabled"] == true;
  let lobby = friendly["lobby"].as_array().cloned().unwrap_or_default();
  let invites = friendly["invites"].as_array().cloned().unwrap_or_default();
  let joined = lobby.iter().any(|p| p["clientId"] == me.as_str());

  // Un match amical à jouer où ma place est réservée : l'invitation a été acceptée.
  let mut matched = Value::Null;
  for m in state["matches"].as_array().cloned().unwrap_or_default() {
    if m["friendly"] != true || m["done"] == true { continue; }
    for side in ["A", "B"] {
      if seat_is_mine(&m, side, &me) {
        let s = &m[if side == "A" { "a" } else { "b" }];
        matched = json!({ "matchId": m["id"], "competitionId": competition_id, "side": side, "name": s["name"], "title": m["title"], "time": m["time"], "taken": false, "friendly": true });
      }
    }
  }
  let others: Vec<Value> = lobby.iter().filter(|p| p["clientId"] != me.as_str()).cloned().collect();
  let incoming: Vec<Value> = invites.iter().filter(|i| i["toId"] == me.as_str() && i["status"] == "pending").cloned().collect();
  let outgoing: Vec<Value> = invites.iter().filter(|i| i["fromId"] == me.as_str()).cloned().collect();
  Ok(json!({ "enabled": enabled, "competitionId": competition_id, "joined": joined, "lobby": others, "incoming": incoming, "outgoing": outgoing, "matched": matched }))
}

/// Entre dans la liste d'attente avec son nom complet (au moins deux mots) et vérifie que le Manager l'a bien enregistré.
#[tauri::command]
async fn friendly_join(station: State<'_, Station>, competition_id: String, full_name: String) -> Result<(), String> {
  let name: String = full_name.split_whitespace().collect::<Vec<_>>().join(" ");
  if name.split(' ').count() < 2 { return Err("Saisissez votre nom complet (prénom et nom).".into()); }
  let cfg = station.cfg.lock().unwrap().clone();
  *station.friendly.lock().unwrap() = Some((competition_id.clone(), name.clone()));
  blocking(move || {
    let mut cmd = friendly_command(&cfg, &competition_id, "stationFriendlyJoin", &name);
    cmd["fullName"] = json!(name);
    post_command(&cfg, &cmd)?;
    for _ in 0..8 {
      std::thread::sleep(Duration::from_millis(250));
      let state = get_state(&cfg)?;
      if state["friendly"]["enabled"] != true { return Err("Les matchs amicaux sont désactivés.".to_string()); }
      if state["friendly"]["lobby"].as_array().map(|l| l.iter().any(|p| p["clientId"] == cfg.client_id.as_str())).unwrap_or(false) { return Ok(()); }
    }
    Err("Inscription refusée : ce nom est peut-être déjà utilisé par un autre joueur en attente.".to_string())
  })
  .await
  .map_err(|e| { *station.friendly.lock().unwrap() = None; e })
}

/// Quitte la liste d'attente.
#[tauri::command]
async fn friendly_leave(station: State<'_, Station>, competition_id: String) -> Result<(), String> {
  *station.friendly.lock().unwrap() = None;
  let cfg = station.cfg.lock().unwrap().clone();
  let cmd = friendly_command(&cfg, &competition_id, "stationFriendlyLeave", "");
  let _ = blocking(move || post_command(&cfg, &cmd)).await;
  Ok(())
}

/// Propose un match amical à un joueur en attente.
#[tauri::command]
async fn friendly_invite(station: State<'_, Station>, competition_id: String, target_id: String) -> Result<(), String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let mut cmd = friendly_command(&cfg, &competition_id, "stationFriendlyInvite", "");
  cmd["targetId"] = json!(target_id);
  blocking(move || post_command(&cfg, &cmd)).await
}

/// Accepte ou refuse une invitation reçue.
#[tauri::command]
async fn friendly_respond(station: State<'_, Station>, competition_id: String, invite_id: String, accept: bool) -> Result<(), String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let mut cmd = friendly_command(&cfg, &competition_id, "stationFriendlyRespond", "");
  cmd["inviteId"] = json!(invite_id);
  cmd["accept"] = json!(accept);
  blocking(move || post_command(&cfg, &cmd)).await
}

/// Bouton « Valider » : demande à la page Monkeytype de lire son résultat (la réponse arrive par `report_result`).
#[tauri::command]
fn check(app: AppHandle, station: State<'_, Station>) -> Result<(), String> {
  if station.current.lock().unwrap().is_none() { return Err("Aucun participant choisi.".into()); }
  let mt = app.get_webview("mt").ok_or("Monkeytype indisponible.")?;
  mt.eval("window.__rutcCheck && window.__rutcCheck()").map_err(|e| e.to_string())
}

/* ------------------------------ commande appelée par la page Monkeytype ------------------------------ */

/// Contrôles puis écriture du WPM dans la bonne case (partie 1 : première case libre ; partie 2 : case unique), puis vérification.
fn submit(cfg: &Config, cur: &Current, wpm: f64, mode: Option<String>, seconds: Option<f64>) -> Result<Value, String> {
  if !(wpm.is_finite() && (0.0..=500.0).contains(&wpm)) { return Err("WPM invalide.".into()); }
  let value = (wpm * 100.0).round() / 100.0;
  let state = get_state(cfg)?;
  let m = find_match(&state, &cur.match_id).ok_or("Match introuvable.")?;
  if m["done"] == true || m["playable"] != true { return Err("Ce match n’est plus ouvert à la saisie.".into()); }
  if !seat_is_mine(m, &cur.side, &cfg.client_id) { return Err("Votre nom n’est plus réservé : revenez à la liste.".into()); }
  if m["started"] != true { return Err("La partie n’a pas commencé.".into()); }
  let timer = &m["timer"];
  if timer["prep"].as_f64().map(|p| p > 0.0).unwrap_or(false) { return Err("Attendez la fin du compte à rebours.".into()); }
  let part = timer["part"].as_u64().unwrap_or(1);

  let list = slots(m, &cur.side);
  let p1_total = list.len() - 1;
  let mut cmd = command(cfg, cur, "stationScore");
  let slot;
  if part == 2 {
    if list[p1_total].is_some() { return Err("Le score de la partie 2 est déjà enregistré.".into()); }
    slot = p1_total;
    cmd["field"] = json!("p2");
  } else {
    let index = list[..p1_total].iter().position(|s| s.is_none()).ok_or("Les scores de la partie 1 sont déjà tous enregistrés.")?;
    // Durée imposée de chaque séance de la partie 1.
    let required = m["sessionSeconds"].as_u64().unwrap_or(0);
    if required > 0 {
      if mode.as_deref() != Some("time") {
        return Err(format!("Mode « time » requis : choisissez un test de {required} secondes."));
      }
      let got = seconds.unwrap_or(-1.0);
      if (got - required as f64).abs() > 0.01 {
        let shown = if got < 0.0 { "inconnue".to_string() } else { format!("{got} s") };
        return Err(format!("Durée incorrecte : la séance doit durer {required} secondes (votre test : {shown})."));
      }
      cmd["testMode"] = json!("time");
      cmd["testSeconds"] = json!(required);
    }
    slot = index;
    cmd["field"] = json!("p1");
    cmd["index"] = json!(index);
  }
  cmd["value"] = json!(value);
  post_command(cfg, &cmd)?;
  // Vérification : le bureau applique la commande de façon asynchrone et peut la refuser.
  for _ in 0..6 {
    std::thread::sleep(Duration::from_millis(400));
    let after = get_state(cfg)?;
    if let Some(m) = find_match(&after, &cur.match_id) {
      let l = slots(m, &cur.side);
      if l.get(slot).copied().flatten().map(|v| (v - value).abs() < 0.005).unwrap_or(false) {
        return Ok(json!({ "wpm": value }));
      }
    }
  }
  Err("Non enregistré : le temps est écoulé ou le bureau a refusé la saisie.".into())
}

#[tauri::command]
async fn report_result(app: AppHandle, station: State<'_, Station>, wpm: Option<f64>, mode: Option<String>, seconds: Option<f64>, error: Option<String>) -> Result<(), String> {
  let notify = |payload: Value| { let _ = app.emit_to("bar", "check:result", payload); };
  if let Some(message) = error { notify(json!({ "ok": false, "message": message })); return Ok(()); }
  let Some(wpm) = wpm else { notify(json!({ "ok": false, "message": "WPM absent." })); return Ok(()); };
  let cur = station.current.lock().unwrap().clone();
  let Some(cur) = cur else { notify(json!({ "ok": false, "message": "Aucun participant choisi." })); return Ok(()); };
  let cfg = station.cfg.lock().unwrap().clone();
  match blocking(move || submit(&cfg, &cur, wpm, mode, seconds)).await {
    Ok(mut info) => { info["ok"] = json!(true); notify(info); }
    Err(message) => {
      // Rien n'a été enregistré : on autorise un nouvel envoi du même résultat.
      if let Some(mt) = app.get_webview("mt") { let _ = mt.eval("window.__rutcForget && window.__rutcForget()"); }
      notify(json!({ "ok": false, "message": message }));
    }
  }
  Ok(())
}

fn main() {
  tauri::Builder::default()
    .setup(|app| {
      let handle = app.handle().clone();
      app.manage(load(&handle)?);

      let window = WindowBuilder::new(app, "main").title("RUTC Station").inner_size(1280.0, 800.0).min_inner_size(800.0, 500.0).build()?;
      let scale = window.scale_factor().unwrap_or(1.0);
      let size = window.inner_size()?;
      let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);

      window.add_child(WebviewBuilder::new("bar", WebviewUrl::App("index.html".into())), LogicalPosition::new(0.0, 0.0), LogicalSize::new(w, h))?;
      window.add_child(
        WebviewBuilder::new("mt", WebviewUrl::External(MONKEYTYPE_URL.parse().unwrap()))
          .initialization_script(PROBE_JS)
          // Le participant reste sur Monkeytype.
          .on_navigation(|url| url.host_str().map(|h| h == "monkeytype.com" || h.ends_with(".monkeytype.com")).unwrap_or(false)),
        LogicalPosition::new(0.0, h),
        LogicalSize::new(1.0, 1.0),
      )?;
      layout(&handle, true);

      let on_resize = handle.clone();
      window.on_window_event(move |event| {
        if let WindowEvent::Resized(_) = event {
          let full = *on_resize.state::<Station>().fullscreen.lock().unwrap();
          layout(&on_resize, full);
        }
      });

      // Signe de vie : renouvelle la place toutes les 10 s (elle expire après 30 s côté bureau).
      let beat = handle.clone();
      std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        let station = beat.state::<Station>();
        let cur = station.current.lock().unwrap().clone();
        let cfg = station.cfg.lock().unwrap().clone();
        if let Some(cur) = cur {
          if !cfg.ip.is_empty() { let _ = post_command(&cfg, &command(&cfg, &cur, "stationSeat")); }
        }
        // Salle d'attente des matchs amicaux : l'inscription expire après 30 s sans signe de vie.
        let waiting = station.friendly.lock().unwrap().clone();
        if let Some((competition_id, name)) = waiting {
          if !cfg.ip.is_empty() {
            let mut cmd = friendly_command(&cfg, &competition_id, "stationFriendlyJoin", &name);
            cmd["fullName"] = json!(name);
            let _ = post_command(&cfg, &cmd);
          }
        }
      });
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![config, set_server, participants, seat, leave, set_view, status, check, report_result, friendly_state, friendly_join, friendly_leave, friendly_invite, friendly_respond])
    .run(tauri::generate_context!())
    .expect("erreur au lancement");
}
