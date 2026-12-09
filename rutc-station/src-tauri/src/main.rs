// RUTC Station : poste du participant.
// Une fenêtre, deux webviews : la barre du haut (page locale `ui/`) et Monkeytype (site embarqué).
// Au clic sur « Valider », le WPM affiché par Monkeytype est lu (probe.js) puis envoyé au serveur de l'application
// bureau avec la commande `setScore` EXISTANTE de la saisie mobile (même lien, même verrou, même moteur de scores).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::webview::WebviewBuilder;
use tauri::window::WindowBuilder;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewUrl, WindowEvent};

const BAR_HEIGHT: f64 = 56.0;
const MONKEYTYPE_URL: &str = "https://monkeytype.com";
const PROBE_JS: &str = include_str!("probe.js");

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct Config {
  /// Adresse du serveur de l'application bureau (ex. http://192.168.1.10:8787).
  #[serde(default)]
  base: String,
  /// Code d'accès du lien (permanent de préférence).
  #[serde(default)]
  token: String,
  /// Identité de ce poste (verrou de saisie côté bureau).
  #[serde(default)]
  client_id: String,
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
  selecting: Mutex<bool>,
}

/* ------------------------------ réseau (bloquant, exécuté hors du fil principal) ------------------------------ */

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
  tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

fn map_status(e: ureq::Error) -> String {
  match e {
    ureq::Error::Status(401, _) => "Lien refusé (révoqué ou code invalide).".into(),
    ureq::Error::Status(503, _) => "L’application de bureau n’est pas prête.".into(),
    ureq::Error::Status(code, _) => format!("Erreur du serveur ({code})."),
    other => format!("Serveur injoignable : {other}"),
  }
}

fn get_state(cfg: &Config) -> Result<Value, String> {
  if cfg.base.is_empty() { return Err("Serveur non configuré.".into()); }
  let url = format!("{}/api/state?t={}", cfg.base, cfg.token);
  ureq::get(&url).timeout(Duration::from_secs(5)).call().map_err(map_status)?.into_json::<Value>().map_err(|e| e.to_string())
}

fn post_command(cfg: &Config, body: &Value) -> Result<(), String> {
  if cfg.base.is_empty() { return Err("Serveur non configuré.".into()); }
  let url = format!("{}/api/command?t={}", cfg.base, cfg.token);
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
  let station = Station { path, cfg: Mutex::new(cfg), current: Mutex::new(None), selecting: Mutex::new(true) };
  save(&station)?;
  Ok(station)
}

/* ------------------------------ disposition : barre + Monkeytype ------------------------------ */

/// `selecting` : la barre occupe toute la fenêtre (choix du nom), Monkeytype est réduit à 1 px.
/// Sinon : barre de 56 px en haut, Monkeytype en dessous.
fn layout(app: &AppHandle, selecting: bool) {
  let Some(window) = app.get_window("main") else { return };
  let scale = window.scale_factor().unwrap_or(1.0);
  let Ok(size) = window.inner_size() else { return };
  let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);
  if let Some(bar) = app.get_webview("bar") {
    let _ = bar.set_position(LogicalPosition::new(0.0, 0.0));
    let _ = bar.set_size(LogicalSize::new(w, if selecting { h } else { BAR_HEIGHT.min(h) }));
  }
  if let Some(mt) = app.get_webview("mt") {
    if selecting {
      let _ = mt.set_position(LogicalPosition::new((w - 1.0).max(0.0), (h - 1.0).max(0.0)));
      let _ = mt.set_size(LogicalSize::new(1.0, 1.0));
    } else {
      let _ = mt.set_position(LogicalPosition::new(0.0, BAR_HEIGHT));
      let _ = mt.set_size(LogicalSize::new(w, (h - BAR_HEIGHT).max(1.0)));
    }
  }
}

/* ------------------------------ commandes (page locale) ------------------------------ */

#[tauri::command]
fn config(station: State<'_, Station>) -> Value {
  let cfg = station.cfg.lock().unwrap();
  json!({ "configured": !cfg.base.is_empty() && !cfg.token.is_empty(), "host": cfg.base })
}

/// Enregistre le lien du serveur (le lien permanent affiché sur l'ordinateur hôte, avec `?t=…`).
#[tauri::command]
fn set_server(station: State<'_, Station>, link: String) -> Result<(), String> {
  let url = url::Url::parse(link.trim()).map_err(|_| "Lien invalide.")?;
  let token = url.query_pairs().find(|(k, _)| k == "t").map(|(_, v)| v.to_string()).filter(|t| !t.is_empty()).ok_or("Le lien doit contenir « ?t=… ».")?;
  let base = url.origin().ascii_serialization();
  if base == "null" { return Err("Lien invalide.".into()); }
  {
    let mut cfg = station.cfg.lock().unwrap();
    cfg.base = base;
    cfg.token = token;
  }
  save(&station)
}

/// Participants du jour : chaque côté (A/B) des matchs ouverts à la saisie.
#[tauri::command]
async fn participants(station: State<'_, Station>) -> Result<Vec<Value>, String> {
  let cfg = station.cfg.lock().unwrap().clone();
  let me = cfg.client_id.clone();
  let state = blocking(move || get_state(&cfg)).await?;
  let competition_id = state["competitionId"].as_str().unwrap_or("").to_string();
  let mut out = vec![];
  for m in state["matches"].as_array().cloned().unwrap_or_default() {
    if m["done"] == true || m["playable"] != true { continue; }
    let busy = m["lock"].is_object() && m["lock"]["clientId"] != me.as_str();
    for side in ["A", "B"] {
      let s = &m[if side == "A" { "a" } else { "b" }];
      let name = s["name"].as_str().unwrap_or("").trim().to_string();
      if name.is_empty() || s["forfeit"] == true { continue; }
      out.push(json!({
        "matchId": m["id"], "competitionId": competition_id, "side": side, "name": name,
        "title": m["title"], "time": m["time"], "busy": busy,
      }));
    }
  }
  Ok(out)
}

/// Le participant a choisi son nom : la barre se réduit et Monkeytype apparaît.
#[tauri::command]
async fn select(app: AppHandle, station: State<'_, Station>, match_id: String, competition_id: String, side: String, name: String) -> Result<(), String> {
  if side != "A" && side != "B" { return Err("Côté invalide.".into()); }
  let cur = Current { match_id, competition_id, side, name };
  *station.current.lock().unwrap() = Some(cur.clone());
  *station.selecting.lock().unwrap() = false;
  layout(&app, false);
  let cfg = station.cfg.lock().unwrap().clone();
  let cmd = command(&cfg, &cur, "lock");
  let _ = blocking(move || post_command(&cfg, &cmd)).await; // le verrou est aussi renouvelé toutes les 10 s
  Ok(())
}

/// Retour à la liste des noms (libère le verrou).
#[tauri::command]
async fn deselect(app: AppHandle, station: State<'_, Station>) -> Result<(), String> {
  let cur = station.current.lock().unwrap().take();
  *station.selecting.lock().unwrap() = true;
  layout(&app, true);
  if let Some(cur) = cur {
    let cfg = station.cfg.lock().unwrap().clone();
    let cmd = command(&cfg, &cur, "unlock");
    let _ = blocking(move || post_command(&cfg, &cmd)).await;
  }
  Ok(())
}

/// Compteur : cases de score remplies pour le participant choisi.
#[tauri::command]
async fn status(station: State<'_, Station>) -> Result<Value, String> {
  let cur = station.current.lock().unwrap().clone().ok_or("Aucun participant choisi.")?;
  let cfg = station.cfg.lock().unwrap().clone();
  let me = cfg.client_id.clone();
  let state = blocking(move || get_state(&cfg)).await?;
  let m = find_match(&state, &cur.match_id).ok_or("Match introuvable (journée terminée ou compétition changée).")?;
  let list = slots(m, &cur.side);
  let busy = m["lock"].is_object() && m["lock"]["clientId"] != me.as_str();
  Ok(json!({
    "name": cur.name,
    "filled": list.iter().filter(|x| x.is_some()).count(),
    "total": list.len(),
    "busy": busy,
    "done": m["done"] == true,
  }))
}

/// Bouton « Valider » : demande à la page Monkeytype de lire son WPM (la réponse arrive par `report_result`).
#[tauri::command]
fn check(app: AppHandle, station: State<'_, Station>) -> Result<(), String> {
  if station.current.lock().unwrap().is_none() { return Err("Aucun participant choisi.".into()); }
  let mt = app.get_webview("mt").ok_or("Monkeytype indisponible.")?;
  mt.eval("window.__rutcCheck && window.__rutcCheck()").map_err(|e| e.to_string())
}

/* ------------------------------ commande appelée par la page Monkeytype ------------------------------ */

/// Écrit le WPM dans la première case libre, puis vérifie auprès du serveur que la valeur a bien été prise en compte.
fn submit(cfg: &Config, cur: &Current, wpm: f64) -> Result<Value, String> {
  if !(wpm.is_finite() && (0.0..=500.0).contains(&wpm)) { return Err("WPM invalide.".into()); }
  let value = (wpm * 100.0).round() / 100.0;
  let state = get_state(cfg)?;
  let m = find_match(&state, &cur.match_id).ok_or("Match introuvable.")?;
  if m["done"] == true || m["playable"] != true { return Err("Ce match n’est plus ouvert à la saisie.".into()); }
  let list = slots(m, &cur.side);
  let index = list.iter().position(|s| s.is_none()).ok_or("Toutes les cases de score sont déjà remplies.")?;
  let mut cmd = command(cfg, cur, "setScore");
  cmd["side"] = json!(cur.side);
  if index < list.len() - 1 {
    cmd["field"] = json!("p1");
    cmd["index"] = json!(index);
  } else {
    cmd["field"] = json!("p2");
  }
  cmd["value"] = json!(value);
  post_command(cfg, &cmd)?;
  // Vérification : le bureau applique la commande de façon asynchrone et peut la refuser (verrou pris par un autre appareil).
  for _ in 0..6 {
    std::thread::sleep(Duration::from_millis(400));
    let after = get_state(cfg)?;
    if let Some(m) = find_match(&after, &cur.match_id) {
      let l = slots(m, &cur.side);
      if l.get(index).copied().flatten().map(|v| (v - value).abs() < 0.005).unwrap_or(false) {
        return Ok(json!({ "wpm": value, "filled": l.iter().filter(|x| x.is_some()).count(), "total": l.len() }));
      }
    }
  }
  Err("Non enregistré : match occupé par un autre appareil, ou non jouable.".into())
}

#[tauri::command]
async fn report_result(app: AppHandle, station: State<'_, Station>, wpm: Option<f64>, error: Option<String>) -> Result<(), String> {
  let notify = |payload: Value| { let _ = app.emit_to("bar", "check:result", payload); };
  if let Some(message) = error { notify(json!({ "ok": false, "message": message })); return Ok(()); }
  let Some(wpm) = wpm else { notify(json!({ "ok": false, "message": "WPM absent." })); return Ok(()); };
  let cur = station.current.lock().unwrap().clone();
  let Some(cur) = cur else { notify(json!({ "ok": false, "message": "Aucun participant choisi." })); return Ok(()); };
  let cfg = station.cfg.lock().unwrap().clone();
  match blocking(move || submit(&cfg, &cur, wpm)).await {
    Ok(mut info) => { info["ok"] = json!(true); notify(info); }
    Err(message) => {
      // Le résultat n'a pas été pris en compte : on autorise un nouvel envoi du même résultat.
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
          let selecting = *on_resize.state::<Station>().selecting.lock().unwrap();
          layout(&on_resize, selecting);
        }
      });

      // Signe de vie : renouvelle le verrou du match toutes les 10 s (il expire après 30 s côté bureau).
      let beat = handle.clone();
      std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        let station = beat.state::<Station>();
        let cur = station.current.lock().unwrap().clone();
        let cfg = station.cfg.lock().unwrap().clone();
        if let Some(cur) = cur {
          if !cfg.base.is_empty() { let _ = post_command(&cfg, &command(&cfg, &cur, "lock")); }
        }
      });
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![config, set_server, participants, select, deselect, status, check, report_result])
    .run(tauri::generate_context!())
    .expect("erreur au lancement");
}
