//! Serveur de saisie à distance : un relais minimal entre l'application bureau et les téléphones.
//!
//! Principe (la logique métier reste dans l'application bureau, en TypeScript) :
//!   téléphone --POST /api/command--> serveur --callback--> application bureau (applique la commande)
//!   application bureau --publish(instantané)--> serveur --WebSocket--> tous les téléphones
//!
//! Le serveur ne touche jamais à la base SQLite. La page mobile (React + HeroUI) est construite avec l'application
//! (`mobile.html` + `assets/`) : le serveur la lit via un `AssetProvider` fourni par l'application.

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use tokio::sync::{broadcast, watch};

/// Un fichier statique de la page mobile.
pub struct Asset {
    pub bytes: Vec<u8>,
    pub mime: String,
}

/// Retourne le fichier demandé (chemin relatif, ex. « mobile.html », « assets/mobile-xxxx.js ») ou `None`.
pub type AssetProvider = Arc<dyn Fn(&str) -> Option<Asset> + Send + Sync>;

/// Affichée si la page mobile n'a pas été construite (développement).
const MISSING_PAGE: &str = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>RUTC</title><body style='font-family:sans-serif;padding:24px'><h2>Page mobile introuvable</h2><p>Sur l’ordinateur, lancez <code>npm run build</code> (ou relancez <code>npm run tauri dev</code>), puis rechargez cette page.</p></body>";

/// Fonction appelée à chaque commande reçue d'un téléphone (ex. : l'émettre vers la fenêtre principale).
pub type CommandHandler = Arc<dyn Fn(Value) + Send + Sync>;

struct Shared {
    token: RwLock<String>,
    permanent_token: RwLock<String>,
    permanent_enabled: std::sync::atomic::AtomicBool,
    snapshot: RwLock<Option<String>>,
    updates: broadcast::Sender<String>,
    clients: AtomicUsize,
    on_command: CommandHandler,
    assets: AssetProvider,
    /// Passe à `true` pour arrêter le serveur et fermer les WebSocket.
    shutdown: Mutex<Option<watch::Sender<bool>>>,
    port: Mutex<Option<u16>>,
}

#[derive(Clone)]
pub struct RemoteServer {
    shared: Arc<Shared>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LanAddress {
    pub interface: String,
    pub ip: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub running: bool,
    pub port: Option<u16>,
    pub clients: usize,
    pub has_snapshot: bool,
}

/// Génère un code d'accès aléatoire de 128 bits (32 caractères hexadécimaux).
pub fn generate_token() -> String {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).expect("générateur aléatoire indisponible");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Adresses IPv4 du réseau local (hors boucle locale et adresses auto-assignées 169.254.x.x).
pub fn lan_addresses() -> Vec<LanAddress> {
    let mut list: Vec<LanAddress> = local_ip_address::list_afinet_netifas()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(name, ip)| match ip {
            IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_link_local() && !v4.is_unspecified() => {
                Some(LanAddress { interface: name, ip: v4.to_string() })
            }
            _ => None,
        })
        .collect();
    // Cartes physiques d'abord (les cartes virtuelles changent d'adresse à chaque redémarrage), puis adresses privées classiques.
    list.sort_by_key(|a| {
        let private = a.ip.parse::<std::net::Ipv4Addr>().map(|ip| ip.is_private()).unwrap_or(false);
        (is_virtual_interface(&a.interface), !private)
    });
    list
}

/// Cartes réseau virtuelles (hyperviseurs, conteneurs) : leur adresse n'est pas stable, elles ne doivent pas servir de favori.
fn is_virtual_interface(name: &str) -> bool {
    let n = name.to_lowercase();
    ["vethernet", "virtualbox", "vbox", "vmware", "hyper-v", "wsl", "docker", "veth", "virbr", "br-"].iter().any(|k| n.contains(k))
}

/// Dessine un QR code en SVG (texte vide -> chaîne vide).
pub fn qr_svg(text: &str) -> String {
    use qrcode::render::svg;
    match qrcode::QrCode::new(text.as_bytes()) {
        Ok(code) => code
            .render::<svg::Color>()
            .min_dimensions(220, 220)
            .quiet_zone(true)
            .dark_color(svg::Color("#000000"))
            .light_color(svg::Color("#ffffff"))
            .build(),
        Err(_) => String::new(),
    }
}

/// Comparaison en temps constant (évite de deviner le code caractère par caractère).
fn same_token(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Code d'accès des postes participants (application RUTC Station). Fixe, connu uniquement de l'application bureau et de RUTC Station :
/// il n'apparaît dans aucun lien affiché (les liens de saisie mobile utilisent d'autres codes) et il ne donne droit qu'aux commandes « station… ».
/// À garder identique à STATION_TOKEN dans rutc-station/src-tauri/src/main.rs.
pub const STATION_TOKEN: &str = "e52bcda20dce7abfcb7ae3123514bf3c";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Role { Mobile, Station }

#[derive(Deserialize)]
struct TokenQuery {
    t: Option<String>,
}

impl Shared {
    fn authorized(&self, query: &TokenQuery) -> bool {
        let Some(candidate) = query.t.as_deref() else { return false };
        let temporary = self.token.read().unwrap();
        if !temporary.is_empty() && same_token(candidate, &temporary) { return true; }
        if !self.permanent_enabled.load(Ordering::Acquire) { return false; }
        let permanent = self.permanent_token.read().unwrap();
        !permanent.is_empty() && same_token(candidate, &permanent)
    }

    /// Qui est derrière ce code ? Le code station est toujours accepté ; les codes mobiles suivent les règles de authorized.
    fn role(&self, query: &TokenQuery) -> Option<Role> {
        let candidate = query.t.as_deref()?;
        if same_token(candidate, STATION_TOKEN) { return Some(Role::Station); }
        if self.authorized(query) { Some(Role::Mobile) } else { None }
    }

    fn is_permanent_token(&self, candidate: &str) -> bool {
        let permanent = self.permanent_token.read().unwrap();
        !permanent.is_empty() && same_token(candidate, &permanent)
    }
}

impl RemoteServer {
    pub fn new(token: String, permanent_token: String, permanent_enabled: bool, on_command: CommandHandler, assets: AssetProvider) -> Self {
        let (updates, _) = broadcast::channel(64);
        Self {
            shared: Arc::new(Shared {
                token: RwLock::new(token),
                permanent_token: RwLock::new(permanent_token),
                permanent_enabled: std::sync::atomic::AtomicBool::new(permanent_enabled),
                snapshot: RwLock::new(None),
                updates,
                clients: AtomicUsize::new(0),
                on_command,
                assets,
                shutdown: Mutex::new(None),
                port: Mutex::new(None),
            }),
        }
    }

    pub fn status(&self) -> Status {
        let port = *self.shared.port.lock().unwrap();
        Status {
            running: port.is_some(),
            port,
            clients: self.shared.clients.load(Ordering::Relaxed),
            has_snapshot: self.shared.snapshot.read().unwrap().is_some(),
        }
    }

    /// Change le code d'accès : les anciens liens / QR codes cessent de fonctionner et les téléphones connectés sont déconnectés.
    pub fn set_token(&self, token: String) {
        *self.shared.token.write().unwrap() = token;
        // Message spécial : les WebSocket ouvertes se ferment (elles ne connaissent plus le bon code).
        let _ = self.shared.updates.send("\u{0}revoke-temporary".to_string());
    }

    /// Autorise ou révoque le lien permanent sans modifier son jeton ni les liens temporaires.
    pub fn set_permanent_enabled(&self, enabled: bool) {
        self.shared.permanent_enabled.store(enabled, Ordering::Release);
        if !enabled {
            let _ = self.shared.updates.send("\u{0}revoke-permanent".to_string());
        }
    }

    /// Publie l'état à jour (envoyé à tous les téléphones). Sans effet si rien n'a changé.
    pub fn publish(&self, snapshot: &Value) {
        let text = snapshot.to_string();
        {
            let mut current = self.shared.snapshot.write().unwrap();
            if current.as_deref() == Some(text.as_str()) {
                return;
            }
            *current = Some(text.clone());
        }
        let _ = self.shared.updates.send(text);
    }

    /// Démarre le serveur sur `preferred_port` (ou, s'il est occupé, sur l'un des 20 suivants). Retourne le port choisi.
    pub async fn start(&self, preferred_port: u16) -> Result<u16, String> {
        if let Some(port) = *self.shared.port.lock().unwrap() {
            return Ok(port);
        }
        let mut listener = None;
        let mut last_error = String::new();
        // Le port demandé d'abord, avec plusieurs tentatives (~3 s) : l'URL du lien permanent reste ainsi la même d'un lancement à l'autre.
        for _ in 0..10 {
            match tokio::net::TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], preferred_port))).await {
                Ok(l) => { listener = Some(l); break; }
                Err(e) => { last_error = e.to_string(); tokio::time::sleep(std::time::Duration::from_millis(300)).await; }
            }
        }
        // Repli seulement si le port reste occupé : l'application signale alors que le lien permanent n'est plus stable.
        if listener.is_none() {
            for offset in 1..=20u16 {
                let port = preferred_port.saturating_add(offset);
                match tokio::net::TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], port))).await {
                    Ok(l) => { listener = Some(l); break; }
                    Err(e) => last_error = e.to_string(),
                }
            }
        }
        let listener = listener.ok_or_else(|| format!("Aucun port libre à partir de {preferred_port} : {last_error}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();

        let (stop_tx, mut stop_rx) = watch::channel(false);
        *self.shared.shutdown.lock().unwrap() = Some(stop_tx);
        *self.shared.port.lock().unwrap() = Some(port);

        let app = Router::new()
            .route("/", get(page))
            .route("/api/state", get(state))
            .route("/api/command", post(command))
            .route("/ws", get(ws_upgrade))
            .fallback(static_file)
            .layer(axum::extract::DefaultBodyLimit::max(16 * 1024))
            .with_state(self.shared.clone());

        let shared = self.shared.clone();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app)
                .with_graceful_shutdown(async move { let _ = stop_rx.wait_for(|stop| *stop).await; })
                .await;
            *shared.port.lock().unwrap() = None;
        });
        Ok(port)
    }

    /// Arrête le serveur (les téléphones sont déconnectés).
    pub fn stop(&self) {
        if let Some(tx) = self.shared.shutdown.lock().unwrap().take() {
            let _ = tx.send(true);
        }
        *self.shared.port.lock().unwrap() = None;
    }
}

/* ------------------------------ routes HTTP ------------------------------ */

fn asset_response(asset: Asset, path: &str) -> Response {
    // Les fichiers de /assets/ ont un nom contenant leur empreinte : cache long. Le reste (page HTML) n'est jamais mis en cache.
    let cache = if path.starts_with("assets/") { "public, max-age=31536000, immutable" } else { "no-store" };
    ([(header::CONTENT_TYPE, asset.mime), (header::CACHE_CONTROL, cache.to_string())], asset.bytes).into_response()
}

async fn page(State(shared): State<Arc<Shared>>) -> Response {
    match (shared.assets)("mobile.html") {
        Some(asset) => asset_response(asset, "mobile.html"),
        None => ([(header::CONTENT_TYPE, "text/html; charset=utf-8")], MISSING_PAGE).into_response(),
    }
}

/// Tout autre chemin : fichier de la page mobile (scripts, styles, polices).
async fn static_file(State(shared): State<Arc<Shared>>, uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    if path.is_empty() || path.contains("..") || path.contains('\\') {
        return StatusCode::NOT_FOUND.into_response();
    }
    match (shared.assets)(path) {
        Some(asset) => asset_response(asset, path),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn state(State(shared): State<Arc<Shared>>, Query(q): Query<TokenQuery>) -> Response {
    if shared.role(&q).is_none() {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    match shared.snapshot.read().unwrap().clone() {
        Some(json) => {
            // `x-server-time` : heure du bureau (ms depuis 1970) au moment de la réponse. Les postes en déduisent le décalage
            // d'horloge pour lire les heures absolues (`endAt`, `prepAt`) du minuteur sans qu'elles soient périmées.
            let mut headers = HeaderMap::new();
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            let now_ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            if let Ok(value) = HeaderValue::from_str(&now_ms.to_string()) {
                headers.insert(HeaderName::from_static("x-server-time"), value);
            }
            (headers, json).into_response()
        }
        None => (StatusCode::SERVICE_UNAVAILABLE, "L'application bureau n'a pas encore publié de données").into_response(),
    }
}

async fn command(State(shared): State<Arc<Shared>>, Query(q): Query<TokenQuery>, _headers: HeaderMap, Json(body): Json<Value>) -> Response {
    let Some(role) = shared.role(&q) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    if shared.snapshot.read().unwrap().is_none() {
        return (StatusCode::SERVICE_UNAVAILABLE, "Application bureau indisponible").into_response();
    }
    if !body.get("type").map(Value::is_string).unwrap_or(false) {
        return (StatusCode::BAD_REQUEST, "Commande invalide").into_response();
    }
    // Cloisonnement : le code station ne passe que les commandes « station… », les codes mobiles jamais.
    let is_station_command = body.get("type").and_then(Value::as_str).map(|t| t.starts_with("station")).unwrap_or(false);
    if (role == Role::Station) != is_station_command {
        return StatusCode::FORBIDDEN.into_response();
    }
    (shared.on_command)(body);
    StatusCode::ACCEPTED.into_response()
}

async fn ws_upgrade(ws: WebSocketUpgrade, State(shared): State<Arc<Shared>>, Query(q): Query<TokenQuery>) -> Response {
    if !shared.authorized(&q) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let permanent = q.t.as_deref().map(|t| shared.is_permanent_token(t)).unwrap_or(false);
    ws.on_upgrade(move |socket| ws_session(socket, shared, permanent))
}

async fn ws_session(mut socket: WebSocket, shared: Arc<Shared>, permanent: bool) {
    shared.clients.fetch_add(1, Ordering::Relaxed);
    let mut updates = shared.updates.subscribe();
    let mut stop = shared.shutdown.lock().unwrap().as_ref().map(|tx| tx.subscribe());

    // État courant dès la connexion.
    let first = shared.snapshot.read().unwrap().clone();
    if let Some(json) = first {
        let _ = socket.send(Message::Text(json)).await;
    }

    loop {
        tokio::select! {
            update = updates.recv() => match update {
                Ok(text) if text == "\u{0}revoke-temporary" && !permanent => break,
                Ok(text) if text == "\u{0}revoke-temporary" => continue,
                Ok(text) if text == "\u{0}revoke-permanent" && permanent => break,
                Ok(text) if text == "\u{0}revoke-permanent" => continue,
                Ok(text) => { if socket.send(Message::Text(text)).await.is_err() { break; } }
                // Retard : on renvoie simplement l'état le plus récent.
                Err(broadcast::error::RecvError::Lagged(_)) => {
                    let latest = shared.snapshot.read().unwrap().clone();
                    if let Some(json) = latest { if socket.send(Message::Text(json)).await.is_err() { break; } }
                }
                Err(_) => break,
            },
            message = socket.recv() => match message {
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                Some(Ok(_)) => {} // « ping » texte du client : sert seulement à garder la connexion vivante
            },
            _ = async {
                match stop.as_mut() { Some(rx) => { let _ = rx.wait_for(|s| *s).await; } None => std::future::pending::<()>().await }
            } => break,
        }
    }
    shared.clients.fetch_sub(1, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    async fn http(port: u16, request: &str) -> String {
        let mut stream = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).await.unwrap();
        out
    }

    #[tokio::test]
    async fn cycle_complet() {
        let received: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(vec![]));
        let sink = received.clone();
        let assets: AssetProvider = Arc::new(|path| match path {
            "mobile.html" => Some(Asset { bytes: b"<html>mobile</html>".to_vec(), mime: "text/html".into() }),
            "assets/a.js" => Some(Asset { bytes: b"console.log(1)".to_vec(), mime: "text/javascript".into() }),
            _ => None,
        });
        let server = RemoteServer::new("temporary".into(), "permanent".into(), true, Arc::new(move |v| sink.lock().unwrap().push(v)), assets);
        let port = server.start(18900).await.unwrap();
        assert!(server.status().running);

        // page publique
        let home = http(port, "GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await;
        assert!(home.contains("200 OK") && home.contains("<html>mobile</html>"));
        // fichiers statiques : trouvé / inconnu / tentative de sortie du dossier
        let js = http(port, "GET /assets/a.js HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await;
        assert!(js.contains("200 OK") && js.contains("immutable") && js.contains("console.log(1)"));
        assert!(http(port, "GET /assets/zzz.js HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("404"));
        assert!(http(port, "GET /assets/../secret HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("404"));
        // sans code -> 401
        assert!(http(port, "GET /api/state HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("401"));
        // bon code mais pas encore d'instantané -> 503
        assert!(http(port, "GET /api/state?t=temporary HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("503"));

        server.publish(&json!({"matches": []}));
        let ok = http(port, "GET /api/state?t=temporary HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await;
        assert!(ok.contains("200 OK") && ok.contains("\"matches\""));
        assert!(ok.to_lowercase().contains("x-server-time:"));

        // commande valide / invalide / non autorisée
        let body = r#"{"type":"setScore","value":3}"#;
        let req = |t: &str, b: &str| format!("POST /api/command?t={t} HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}", b.len());
        assert!(http(port, &req("temporary", body)).await.contains("202"));
        assert!(http(port, &req("temporary", r#"{"x":1}"#)).await.contains("400"));
        assert!(http(port, &req("faux", body)).await.contains("401"));
        assert_eq!(received.lock().unwrap().len(), 1);

        // changement de code
        server.set_token("nouveau-temporaire".into());
        assert!(http(port, "GET /api/state?t=temporary HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("401"));
        // Le jeton permanent reste valide malgré la rotation du jeton temporaire.
        assert!(http(port, "GET /api/state?t=permanent HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("200 OK"));
        server.set_permanent_enabled(false);
        assert!(http(port, "GET /api/state?t=permanent HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("401"));
        assert!(http(port, "GET /api/state?t=nouveau-temporaire HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("200 OK"));
        server.set_permanent_enabled(true);
        assert!(http(port, "GET /api/state?t=permanent HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").await.contains("200 OK"));
        server.stop();
    }

    #[test]
    fn utilitaires() {
        assert_eq!(generate_token().len(), 32);
        assert!(qr_svg("http://192.168.1.10:8787/?t=abc").starts_with("<?xml") || qr_svg("x").contains("<svg"));
        assert!(same_token("abc", "abc") && !same_token("abc", "abd") && !same_token("abc", "ab"));
        assert_eq!(STATION_TOKEN.len(), 32);
    }
}
