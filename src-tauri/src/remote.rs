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
  enabled: bool,
  running: bool,
  port: Option<u16>,
  clients: usize,
  has_snapshot: bool,
  public_url: String,
  links: Vec<Link>,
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
    .unwrap_or(Config { enabled: false, token: String::new(), port: DEFAULT_PORT, public_url: String::new() });
  if config.token.len() < 32 { config.token = generate_token(); }

  let handle = app.clone();
  let server = RemoteServer::new(
    config.token.clone(),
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
  let mut links = vec![];
  if let Some(port) = status.port {
    for address in lan_addresses() {
      let url = format!("http://{}:{}/?t={}", address.ip, port, config.token);
      links.push(Link { kind: "local".into(), label: format!("Réseau local ({})", address.interface), qr: qr_svg(&url), url });
    }
  }
  let public = clean_public_url(&config.public_url);
  if status.running && !public.is_empty() {
    let url = format!("{}/?t={}", public, config.token);
    links.insert(0, Link { kind: "public".into(), label: "Accès à distance".into(), qr: qr_svg(&url), url });
  }
  Info {
    enabled: config.enabled,
    running: status.running,
    port: status.port,
    clients: status.clients,
    has_snapshot: status.has_snapshot,
    public_url: config.public_url,
    links,
    error: state.last_error.lock().unwrap().clone(),
  }
}

#[tauri::command]
pub async fn remote_info(state: State<'_, RemoteState>) -> Result<Info, String> {
  Ok(build_info(&state))
}

/// Active ou désactive le serveur (le choix est mémorisé pour le prochain démarrage).
#[tauri::command]
pub async fn remote_set_enabled(state: State<'_, RemoteState>, enabled: bool) -> Result<Info, String> {
  let previous = state.config.lock().unwrap().clone();
  let (port, token) = {
    let mut config = state.config.lock().unwrap();
    config.enabled = enabled;
    // Désactiver le lien révoque aussi son ancien code : un favori copié avant
    // la désactivation ne doit pas redevenir valide lors d'une réactivation.
    if !enabled {
      config.token = generate_token();
    }
    (config.port, config.token.clone())
  };
  if let Err(error) = save(&state) {
    *state.config.lock().unwrap() = previous;
    return Err(error);
  }
  if enabled {
    match state.server.start(port).await {
      Ok(_) => state.last_error.lock().unwrap().clear(),
      Err(e) => *state.last_error.lock().unwrap() = e,
    }
  } else {
    // Changer le code avant l'arrêt invalide immédiatement les requêtes HTTP
    // et ferme les WebSockets déjà ouvertes.
    state.server.set_token(token);
    state.server.stop();
    state.last_error.lock().unwrap().clear();
  }
  Ok(build_info(&state))
}

/// Nouveau code d'accès : les anciens liens / QR codes et les téléphones connectés sont révoqués.
#[tauri::command]
pub async fn remote_regenerate_token(state: State<'_, RemoteState>) -> Result<Info, String> {
  let token = generate_token();
  state.config.lock().unwrap().token = token.clone();
  state.server.set_token(token);
  save(&state)?;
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
