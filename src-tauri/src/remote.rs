// Saisie des scores à distance : pont entre l'application et le serveur `rutc-remote`.
// - Les commandes des téléphones sont transmises à la fenêtre principale (évènement `remote:command`).
// - La fenêtre principale publie l'état à jour (`remote_publish`) qui est diffusé aux téléphones.
// Le serveur est désactivé par défaut : il ne s'ouvre qu'après activation explicite par l'utilisateur.

use rutc_remote::{generate_token, lan_addresses, qr_svg, Asset, AssetProvider, RemoteServer};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

const DEFAULT_PORT: u16 = 8787;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Config {
  #[serde(default)]
  enabled: bool,
  #[serde(default)]
  token: String,
  /// Jeton immuable du lien permanent (ne jamais régénérer après sa création).
  #[serde(default)]
  permanent_token: String,
  #[serde(default)]
  permanent_enabled: bool,
  #[serde(default = "default_port")]
  port: u16,
  /// Adresse publique éventuelle (redirection de port, Tailscale, tunnel…), pour l'accès hors du réseau local.
  #[serde(default)]
  public_url: String,
}
fn default_port() -> u16 { DEFAULT_PORT }

pub struct RemoteState {
  server: RemoteServer,
  path: PathBuf,
  config: Mutex<Config>,
  last_error: Mutex<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
  kind: String,
  label: String,
  url: String,
  qr: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
  permanent_enabled: bool,
  running: bool,
  port: Option<u16>,
  clients: usize,
  has_snapshot: bool,
  public_url: String,
  links: Vec<Link>,
  permanent_links: Vec<Link>,
  error: String,
}

fn save(state: &RemoteState) -> Result<(), String> {
  let config = state.config.lock().unwrap().clone();
  let text = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
  std::fs::write(&state.path, text).map_err(|e| e.to_string())
}

fn mime_of(path: &str) -> &'static str {
  match path.rsplit('.').next().unwrap_or("") {
    "html" => "text/html; charset=utf-8",
    "js" | "mjs" => "text/javascript; charset=utf-8",
    "css" => "text/css; charset=utf-8",
    "json" => "application/json",
    "svg" => "image/svg+xml",
    "png" => "image/png",
    "ico" => "image/x-icon",
    "woff2" => "font/woff2",
    "woff" => "font/woff",
    _ => "application/octet-stream",
  }
}

/// Fichiers de la page mobile (mobile.html + assets/), construits avec l'application (`vite build`).
/// - Version installée : lus dans les ressources embarquées (frontendDist).
/// - Développement : lus dans le dossier `dist/` (tenu à jour par `npm run tauri dev`).
fn asset_provider(app: AppHandle) -> AssetProvider {
  Arc::new(move |path: &str| {
    #[cfg(debug_assertions)]
    {
      let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("dist").join(path);
      if let Ok(bytes) = std::fs::read(&file) {
        return Some(Asset { bytes, mime: mime_of(path).to_string() });
      }
    }
    app.asset_resolver().get(path.to_string()).map(|asset| Asset { bytes: asset.bytes, mime: asset.mime_type })
  })
}

/// Charge la configuration, crée le serveur et le démarre si l'utilisateur l'avait activé.
pub fn init(app: &AppHandle) -> Result<RemoteState, String> {
  let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let path = dir.join("remote.json");
  let mut config: Config = std::fs::read_to_string(&path)
    .ok()
    .and_then(|text| serde_json::from_str(&text).ok())
    .unwrap_or(Config { enabled: false, token: String::new(), permanent_token: String::new(), permanent_enabled: true, port: DEFAULT_PORT, public_url: String::new() });
  if config.token.len() < 32 { config.token = generate_token(); }
  if config.permanent_token.len() < 32 { config.permanent_token = generate_token(); }

  let handle = app.clone();
  let server = RemoteServer::new(
    config.token.clone(),
    config.permanent_token.clone(),
    config.permanent_enabled,
    Arc::new(move |command: Value| { let _ = handle.emit("remote:command", command); }),
    asset_provider(app.clone()),
  );
  let state = RemoteState { server, path, config: Mutex::new(config.clone()), last_error: Mutex::new(String::new()) };
  save(&state)?;

  if config.enabled {
    let server = state.server.clone();
    tauri::async_runtime::spawn(async move { let _ = server.start(config.port).await; });
  }
  Ok(state)
}

fn clean_public_url(raw: &str) -> String {
  let url = raw.trim().trim_end_matches('/').to_string();
  if url.is_empty() || url.contains("://") { url } else { format!("http://{url}") }
}

fn build_info(state: &RemoteState) -> Info {
  let config = state.config.lock().unwrap().clone();
  let status = state.server.status();
  // Le port demandé était occupé : l'adresse du lien permanent a changé, il faut le dire clairement.
  if let Some(port) = status.port {
    if port != config.port {
      *state.last_error.lock().unwrap() = format!("Le port {} est occupé par un autre programme : le serveur utilise le port {}. Le lien permanent a changé ; fermez l'autre programme (ou une ancienne instance de RUTC) et relancez.", config.port, port);
    }
  }
  let mut links = vec![];
  let mut permanent_links = vec![];
  if let Some(port) = status.port {
    for address in lan_addresses() {
      let temporary_url = format!("http://{}:{}/?t={}", address.ip, port, config.token);
      links.push(Link { kind: "local".into(), label: format!("Réseau local ({})", address.interface), qr: qr_svg(&temporary_url), url: temporary_url });
      let permanent_url = format!("http://{}:{}/?t={}", address.ip, port, config.permanent_token);
      permanent_links.push(Link { kind: "local".into(), label: format!("Réseau local ({})", address.interface), qr: qr_svg(&permanent_url), url: permanent_url });
    }
  }
  let public = clean_public_url(&config.public_url);
  if status.running && !public.is_empty() {
    let temporary_url = format!("{}/?t={}", public, config.token);
    links.insert(0, Link { kind: "public".into(), label: "Accès à distance".into(), qr: qr_svg(&temporary_url), url: temporary_url });
    let permanent_url = format!("{}/?t={}", public, config.permanent_token);
    permanent_links.insert(0, Link { kind: "public".into(), label: "Accès à distance".into(), qr: qr_svg(&permanent_url), url: permanent_url });
  }
  Info {
    permanent_enabled: config.permanent_enabled,
    running: status.running,
    port: status.port,
    clients: status.clients,
    has_snapshot: status.has_snapshot,
    public_url: config.public_url,
    links,
    permanent_links,
    error: state.last_error.lock().unwrap().clone(),
  }
}

#[tauri::command]
pub async fn remote_info(state: State<'_, RemoteState>) -> Result<Info, String> {
  Ok(build_info(&state))
}

/// Démarre le serveur mobile sans modifier l'autorisation du lien permanent.
#[tauri::command]
pub async fn remote_start(state: State<'_, RemoteState>) -> Result<Info, String> {
  {
    state.config.lock().unwrap().enabled = true;
  }
  save(&state)?;
  if !state.server.status().running {
    let port = state.config.lock().unwrap().port;
    match state.server.start(port).await {
      Ok(_) => state.last_error.lock().unwrap().clear(),
      Err(e) => *state.last_error.lock().unwrap() = e,
    }
  }
  Ok(build_info(&state))
}

/// Autorise ou révoque le lien permanent. Son URL et son jeton ne changent jamais.
/// Le serveur reste actif afin que les liens temporaires continuent de fonctionner.
#[tauri::command]
pub async fn remote_set_enabled(state: State<'_, RemoteState>, enabled: bool) -> Result<Info, String> {
  let previous = state.config.lock().unwrap().clone();
  {
    let mut config = state.config.lock().unwrap();
    config.permanent_enabled = enabled;
    // Le serveur doit rester disponible pour les liens temporaires, même si le permanent est révoqué.
    config.enabled = true;
  }
  if let Err(error) = save(&state) {
    *state.config.lock().unwrap() = previous;
    return Err(error);
  }
  state.server.set_permanent_enabled(enabled);
  if !state.server.status().running {
    let port = state.config.lock().unwrap().port;
    match state.server.start(port).await {
      Ok(_) => state.last_error.lock().unwrap().clear(),
      Err(e) => *state.last_error.lock().unwrap() = e,
    }
  }
  Ok(build_info(&state))
}

/// Renouvelle uniquement le lien temporaire ; le lien permanent reste inchangé et ses sessions restent actives.
#[tauri::command]
pub async fn remote_regenerate_token(state: State<'_, RemoteState>) -> Result<Info, String> {
  let previous = state.config.lock().unwrap().clone();
  let token = generate_token();
  state.config.lock().unwrap().token = token.clone();
  if let Err(error) = save(&state) {
    *state.config.lock().unwrap() = previous;
    return Err(error);
  }
  state.server.set_token(token);
  Ok(build_info(&state))
}

#[tauri::command]
pub async fn remote_set_public_url(state: State<'_, RemoteState>, url: String) -> Result<Info, String> {
  state.config.lock().unwrap().public_url = url;
  save(&state)?;
  Ok(build_info(&state))
}

/// Appelée par la fenêtre principale à chaque changement : diffuse l'état aux téléphones.
#[tauri::command]
pub async fn remote_publish(state: State<'_, RemoteState>, snapshot: Value) -> Result<(), String> {
  state.server.publish(&snapshot);
  Ok(())
}
