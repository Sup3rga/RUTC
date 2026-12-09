#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod database;
mod remote;

use std::sync::Mutex;
use tauri::{Builder, Manager};

fn main() {
  Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .setup(|app| {
      let path = database::resolve_path(app.handle())?;
      let conn = database::open(&path)?;
      app.manage(database::Db(Mutex::new(conn), path));
      app.manage(remote::init(app.handle())?);
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      database::load_all,
      database::save_competition_data,
      database::delete_competition,
      database::export_competitions,
      database::read_competitions_file,
      database::write_file,
      remote::remote_info,
      remote::remote_start,
      remote::remote_set_enabled,
      remote::remote_regenerate_token,
      remote::remote_set_public_url,
      remote::remote_publish,
    ])
    .run(tauri::generate_context!())
    .expect("erreur au lancement");
}
