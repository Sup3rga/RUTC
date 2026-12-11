// Toutes les commandes sont déclarées : seule `report_result` sera autorisée pour la page Monkeytype (voir capabilities/monkeytype.json).
fn main() {
  tauri_build::try_build(
    tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
      "config", "set_server", "participants", "seat", "leave", "set_view", "status", "check", "report_result",
      "friendly_state", "friendly_join", "friendly_leave", "friendly_invite", "friendly_respond",
    ])),
  )
  .unwrap();
}
