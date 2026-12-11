use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::fs;
use tauri::{AppHandle, Manager, State};

// ---------------------------------------------------------------------------
// Modèles : les noms JSON sont en camelCase, identiques aux types TypeScript
// (src/types.ts). Plus aucune conversion manuelle côté frontend.
// ---------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Competition {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub start_date: String,
  #[serde(default)]
  pub end_date: String,
  pub mode: String,
  pub pool_size: i32,
  #[serde(default = "default_pool_mode")]
  pub pool_mode: String,
  #[serde(default)]
  pub min_rest_days: i32,
  pub inactive_periods: Value,
  pub sections: Value,
  pub categories: Value,
  pub labels: Value,
  pub plan_display: Value,
  pub bonus_points: Value,
  #[serde(default = "default_pool_scheduling_order")]
  pub pool_scheduling_order: String,
  #[serde(default = "default_true")]
  pub preemptive_pool_scheduling: bool,
  #[serde(default = "default_max_matches_per_day")]
  pub max_matches_per_day: i32,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub pool_home_and_away: Option<bool>,
  #[serde(default)]
  pub finals_home_and_away: bool,
  #[serde(default)]
  pub canonical_pool_count: bool,
}
fn default_pool_scheduling_order() -> String { "ascending".to_string() }
fn default_true() -> bool { true }
fn default_max_matches_per_day() -> i32 { 4 }


#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Participant {
  pub id: String,
  #[serde(default)]
  pub code: String,
  #[serde(default)]
  pub last_name: String,
  #[serde(default)]
  pub first_name: String,
  #[serde(default)]
  pub section_id: String,
  #[serde(default)]
  pub class_name: String,
  #[serde(default)]
  pub label: String,
  #[serde(default)]
  pub level: f64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub forfeit: Option<bool>,
  #[serde(default)]
  pub bonus_points: i32,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Match {
  pub id: String,
  pub stage: String,
  pub participant_a_id: String,
  pub participant_b_id: String,
  pub scores_part1_a: Value,
  pub scores_part1_b: Value,
  pub score_part2_a: Option<f64>,
  pub score_part2_b: Option<f64>,
  pub factor_a: f64,
  pub factor_b: f64,
  pub forfeit_a: bool,
  pub forfeit_b: bool,
  pub final_score_a: f64,
  pub final_score_b: f64,
  pub is_done: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub scheduled_day: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub scheduled_time: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub validated_at: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub bonus_points_a: Option<i32>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub bonus_points_b: Option<i32>,
}

fn default_pool_mode() -> String { "strict".to_string() }

/// Une compétition complète (même forme que `CompetitionData` côté TypeScript).
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionData {
  pub competition: Competition,
  pub participants: Vec<Participant>,
  pub matches: Vec<Match>,
  #[serde(default)]
  pub pools: Value,
  #[serde(default)]
  pub winners: Value,
  #[serde(default)]
  pub completed_stages: Value,
  #[serde(default)]
  pub is_started: bool,
  /// Image du trophée (data URL PNG), conservée dans la colonne `state`.
  #[serde(default)]
  pub trophy_image: String,
  /// Plafonds de matchs par intervalle de dates, conservés dans la colonne `state`.
  #[serde(default)]
  pub match_limits: Value,
  /// Matchs amicaux (JSON libre, hors compétition), conservés dans la colonne `state`.
  #[serde(default)]
  pub friendly_matches: Value,
  /// Réglages des matchs amicaux (autorisation Station, durées), conservés dans la colonne `state`.
  #[serde(default)]
  pub friendly_options: Value,
}

/// Connexion unique partagée (une seule écriture à la fois, pas de « database is locked »).
/// (connexion, chemin du fichier de la base)
pub struct Db(pub Mutex<Connection>, pub PathBuf);

// ---------------------------------------------------------------------------
// Ouverture / schéma
// ---------------------------------------------------------------------------

/// La base vit dans le dossier de données de l'application, PAS dans `src-tauri/` :
/// en développement, Tauri surveille ce dossier et relançait l'appli à chaque écriture.
pub fn resolve_path(app: &AppHandle) -> Result<PathBuf, String> {
  let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let path = dir.join("rutc.db");
  // Migration : ancienne base créée dans le dossier courant (src-tauri/rutc.db en dev)
  let legacy = Path::new("rutc.db");
  if !path.exists() && legacy.exists() {
    let _ = std::fs::copy(legacy, &path);
  }
  Ok(path)
}

pub fn open(path: &Path) -> Result<Connection, String> {
  let conn = Connection::open(path).map_err(|e| e.to_string())?;
  conn
    .execute_batch(
      "PRAGMA journal_mode = WAL;
       PRAGMA foreign_keys = ON;
       PRAGMA busy_timeout = 5000;",
    )
    .map_err(|e| e.to_string())?;
  init_schema(&conn)?;
  Ok(conn)
}

fn has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, String> {
  let mut stmt = conn
    .prepare(&format!("PRAGMA table_info({table})"))
    .map_err(|e| e.to_string())?;
  let names = stmt
    .query_map([], |r| r.get::<_, String>(1))
    .map_err(|e| e.to_string())?;
  for n in names {
    if n.map_err(|e| e.to_string())? == column {
      return Ok(true);
    }
  }
  Ok(false)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
  conn
    .execute_batch(
      r#"
    CREATE TABLE IF NOT EXISTS competitions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      mode TEXT NOT NULL,
      pool_size INTEGER NOT NULL,
      inactive_periods TEXT NOT NULL DEFAULT '[]',
      sections TEXT NOT NULL DEFAULT '[]',
      categories TEXT NOT NULL DEFAULT '[]',
      labels TEXT NOT NULL DEFAULT '[]',
      plan_display TEXT NOT NULL DEFAULT '{}',
      bonus_points TEXT NOT NULL DEFAULT '{}',
      pool_scheduling_order TEXT NOT NULL DEFAULT 'ascending',
      preemptive_pool_scheduling INTEGER NOT NULL DEFAULT 1,
      max_matches_per_day INTEGER NOT NULL DEFAULT 4
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      competition_id TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      first_name TEXT NOT NULL DEFAULT '',
      section_id TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL DEFAULT '',
      label TEXT NOT NULL DEFAULT '',
      level REAL NOT NULL DEFAULT 0,
      forfeit INTEGER NOT NULL DEFAULT 0,
      bonus_points INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      competition_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      participant_a_id TEXT NOT NULL,
      participant_b_id TEXT NOT NULL,
      scores_part1_a TEXT NOT NULL DEFAULT '[]',
      scores_part1_b TEXT NOT NULL DEFAULT '[]',
      score_part2_a REAL,
      score_part2_b REAL,
      factor_a REAL NOT NULL DEFAULT 1,
      factor_b REAL NOT NULL DEFAULT 1,
      forfeit_a INTEGER NOT NULL DEFAULT 0,
      forfeit_b INTEGER NOT NULL DEFAULT 0,
      final_score_a REAL NOT NULL DEFAULT 0,
      final_score_b REAL NOT NULL DEFAULT 0,
      is_done INTEGER NOT NULL DEFAULT 0,
      scheduled_day TEXT,
      scheduled_time TEXT,
      validated_at TEXT,
      bonus_points_a INTEGER,
      bonus_points_b INTEGER,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_participants_comp ON participants(competition_id);
    CREATE INDEX IF NOT EXISTS idx_matches_comp ON matches(competition_id);
    "#,
    )
    .map_err(|e| e.to_string())?;

  // Migration : pools / vainqueurs / étapes / « lancée » n'étaient jamais sauvegardés.
  if !has_column(conn, "competitions", "state")? {
    conn
      .execute("ALTER TABLE competitions ADD COLUMN state TEXT NOT NULL DEFAULT '{}'", [])
      .map_err(|e| e.to_string())?;
  }
  if !has_column(conn, "matches", "bonus_points_a")? {
    conn.execute("ALTER TABLE matches ADD COLUMN bonus_points_a INTEGER", []).map_err(|e| e.to_string())?;
  }
  if !has_column(conn, "matches", "bonus_points_b")? {
    conn.execute("ALTER TABLE matches ADD COLUMN bonus_points_b INTEGER", []).map_err(|e| e.to_string())?;
  }
  // Migration : mode des pools (strict / permissive)
  if !has_column(conn, "competitions", "pool_mode")? {
    conn
      .execute("ALTER TABLE competitions ADD COLUMN pool_mode TEXT NOT NULL DEFAULT 'strict'", [])
      .map_err(|e| e.to_string())?;
  }
  if !has_column(conn, "competitions", "pool_scheduling_order")? {
    conn.execute("ALTER TABLE competitions ADD COLUMN pool_scheduling_order TEXT NOT NULL DEFAULT 'ascending'", []).map_err(|e| e.to_string())?;
  }
  if !has_column(conn, "competitions", "preemptive_pool_scheduling")? {
    conn.execute("ALTER TABLE competitions ADD COLUMN preemptive_pool_scheduling INTEGER NOT NULL DEFAULT 1", []).map_err(|e| e.to_string())?;
  }
  if !has_column(conn, "competitions", "max_matches_per_day")? {
    conn.execute("ALTER TABLE competitions ADD COLUMN max_matches_per_day INTEGER NOT NULL DEFAULT 4", []).map_err(|e| e.to_string())?;
  }
  // Migration : heure planifiée du match (11:40 par défaut côté interface).
  if !has_column(conn, "matches", "scheduled_time")? {
    conn.execute("ALTER TABLE matches ADD COLUMN scheduled_time TEXT", []).map_err(|e| e.to_string())?;
  }
  // Migration : jours de repos minimum entre deux matchs d'un participant
  if !has_column(conn, "competitions", "min_rest_days")? {
    conn
      .execute("ALTER TABLE competitions ADD COLUMN min_rest_days INTEGER NOT NULL DEFAULT 0", [])
      .map_err(|e| e.to_string())?;
  }
  Ok(())
}

// ---------------------------------------------------------------------------
// Utilitaires JSON
// ---------------------------------------------------------------------------

/// Lit une colonne JSON. Répare aussi les anciennes valeurs « double encodées » ("\"[]\"").
fn parse_json(text: &str, default: Value) -> Value {
  let mut v: Value = serde_json::from_str(text).unwrap_or(Value::Null);
  if let Value::String(inner) = &v {
    v = serde_json::from_str(inner).unwrap_or(Value::Null);
  }
  let same_kind = matches!(
    (&v, &default),
    (Value::Array(_), Value::Array(_)) | (Value::Object(_), Value::Object(_))
  );
  if same_kind { v } else { default }
}

fn arr() -> Value { Value::Array(vec![]) }
fn obj() -> Value { Value::Object(Default::default()) }
fn to_json(v: &Value) -> String { serde_json::to_string(v).unwrap_or_else(|_| "null".into()) }

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

fn load_all_inner(conn: &Connection) -> Result<Vec<CompetitionData>, String> {
  let e = |x: rusqlite::Error| x.to_string();

  let mut stmt = conn
    .prepare(
      "SELECT id, name, start_date, end_date, mode, pool_size, inactive_periods, sections, categories, labels, plan_display, bonus_points, state, pool_mode, min_rest_days, pool_scheduling_order, preemptive_pool_scheduling, max_matches_per_day
       FROM competitions ORDER BY rowid",
    )
    .map_err(e)?;
  let rows = stmt
    .query_map([], |row| {
      let state = parse_json(&row.get::<_, String>(12)?, obj());
      let competition = Competition {
        id: row.get(0)?,
        name: row.get(1)?,
        start_date: row.get(2)?,
        end_date: row.get(3)?,
        mode: row.get(4)?,
        pool_size: row.get(5)?,
        pool_mode: row.get(13)?,
        min_rest_days: row.get(14)?,
        inactive_periods: parse_json(&row.get::<_, String>(6)?, arr()),
        sections: parse_json(&row.get::<_, String>(7)?, arr()),
        categories: parse_json(&row.get::<_, String>(8)?, arr()),
        labels: parse_json(&row.get::<_, String>(9)?, arr()),
        plan_display: parse_json(&row.get::<_, String>(10)?, obj()),
        bonus_points: parse_json(&row.get::<_, String>(11)?, obj()),
        pool_scheduling_order: row.get(15)?,
        preemptive_pool_scheduling: row.get::<_, i32>(16)? != 0,
        max_matches_per_day: row.get(17)?,
        pool_home_and_away: state.get("competitionOptions").and_then(|v| v.get("poolHomeAndAway")).and_then(|v| v.as_bool()),
        finals_home_and_away: state.get("competitionOptions").and_then(|v| v.get("finalsHomeAndAway")).and_then(|v| v.as_bool()).unwrap_or(false),
        canonical_pool_count: state.get("competitionOptions").and_then(|v| v.get("canonicalPoolCount")).and_then(|v| v.as_bool()).unwrap_or(false),
      };
      Ok(CompetitionData {
        competition,
        participants: vec![],
        matches: vec![],
        pools: state.get("pools").cloned().unwrap_or_else(obj),
        winners: state.get("winners").cloned().unwrap_or_else(obj),
        completed_stages: state.get("completedStages").cloned().unwrap_or_else(obj),
        is_started: state.get("isStarted").and_then(|v| v.as_bool()).unwrap_or(false),
        trophy_image: state.get("trophyImage").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        match_limits: state.get("matchLimits").cloned().unwrap_or_else(arr),
        friendly_matches: state.get("friendlyMatches").cloned().unwrap_or_else(arr),
        friendly_options: state.get("friendlyOptions").cloned().unwrap_or_else(obj),
      })
    })
    .map_err(e)?;
  let mut out: Vec<CompetitionData> = Vec::new();
  for r in rows {
    out.push(r.map_err(e)?);
  }

  let mut pstmt = conn
    .prepare(
      "SELECT id, code, last_name, first_name, section_id, class_name, label, level, forfeit, bonus_points
       FROM participants WHERE competition_id = ?1 ORDER BY rowid",
    )
    .map_err(e)?;
  let mut mstmt = conn
    .prepare(
      "SELECT id, stage, participant_a_id, participant_b_id, scores_part1_a, scores_part1_b, score_part2_a, score_part2_b,
              factor_a, factor_b, forfeit_a, forfeit_b, final_score_a, final_score_b, is_done, scheduled_day, scheduled_time, validated_at, bonus_points_a, bonus_points_b
       FROM matches WHERE competition_id = ?1 ORDER BY rowid",
    )
    .map_err(e)?;

  for data in out.iter_mut() {
    let cid = data.competition.id.clone();
    let prows = pstmt
      .query_map([&cid], |row| {
        Ok(Participant {
          id: row.get(0)?,
          code: row.get(1)?,
          last_name: row.get(2)?,
          first_name: row.get(3)?,
          section_id: row.get(4)?,
          class_name: row.get(5)?,
          label: row.get(6)?,
          level: row.get(7)?,
          forfeit: Some(row.get::<_, i32>(8)? != 0),
          bonus_points: row.get(9)?,
        })
      })
      .map_err(e)?;
    for r in prows {
      data.participants.push(r.map_err(e)?);
    }

    let mrows = mstmt
      .query_map([&cid], |row| {
        Ok(Match {
          id: row.get(0)?,
          stage: row.get(1)?,
          participant_a_id: row.get(2)?,
          participant_b_id: row.get(3)?,
          scores_part1_a: parse_json(&row.get::<_, String>(4)?, arr()),
          scores_part1_b: parse_json(&row.get::<_, String>(5)?, arr()),
          score_part2_a: row.get(6)?,
          score_part2_b: row.get(7)?,
          factor_a: row.get(8)?,
          factor_b: row.get(9)?,
          forfeit_a: row.get::<_, i32>(10)? != 0,
          forfeit_b: row.get::<_, i32>(11)? != 0,
          final_score_a: row.get(12)?,
          final_score_b: row.get(13)?,
          is_done: row.get::<_, i32>(14)? != 0,
          scheduled_day: row.get(15)?,
          scheduled_time: row.get(16)?,
          validated_at: row.get(17)?,
          bonus_points_a: row.get(18)?,
          bonus_points_b: row.get(19)?,
        })
      })
      .map_err(e)?;
    for r in mrows {
      data.matches.push(r.map_err(e)?);
    }
  }
  Ok(out)
}

// ---------------------------------------------------------------------------
// Écriture (une transaction = tout ou rien)
// ---------------------------------------------------------------------------

fn save_inner(conn: &mut Connection, data: &CompetitionData) -> Result<(), String> {
  let e = |x: rusqlite::Error| x.to_string();
  let c = &data.competition;
  let state = serde_json::json!({
    "pools": data.pools,
    "winners": data.winners,
    "completedStages": data.completed_stages,
    "isStarted": data.is_started,
    "trophyImage": data.trophy_image,
    "matchLimits": data.match_limits,
    "friendlyMatches": data.friendly_matches,
    "friendlyOptions": data.friendly_options,
    "competitionOptions": {
      "poolHomeAndAway": data.competition.pool_home_and_away,
      "finalsHomeAndAway": data.competition.finals_home_and_away,
      "canonicalPoolCount": data.competition.canonical_pool_count,
    },
  });

  let tx = conn.transaction().map_err(e)?;

  // UPSERT (et non INSERT OR REPLACE : REPLACE supprime la ligne et, avec les clés étrangères, ses enfants).
  tx.execute(
    r#"INSERT INTO competitions
      (id, name, start_date, end_date, mode, pool_size, inactive_periods, sections, categories, labels, plan_display, bonus_points, state, pool_mode, min_rest_days, pool_scheduling_order, preemptive_pool_scheduling, max_matches_per_day)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name, start_date = excluded.start_date, end_date = excluded.end_date,
        mode = excluded.mode, pool_size = excluded.pool_size,
        inactive_periods = excluded.inactive_periods, sections = excluded.sections,
        categories = excluded.categories, labels = excluded.labels,
        plan_display = excluded.plan_display, bonus_points = excluded.bonus_points,
        state = excluded.state, pool_mode = excluded.pool_mode, min_rest_days = excluded.min_rest_days,
        pool_scheduling_order = excluded.pool_scheduling_order,
        preemptive_pool_scheduling = excluded.preemptive_pool_scheduling,
        max_matches_per_day = excluded.max_matches_per_day"#,
    params![
      c.id, c.name, c.start_date, c.end_date, c.mode, c.pool_size,
      to_json(&c.inactive_periods), to_json(&c.sections), to_json(&c.categories),
      to_json(&c.labels), to_json(&c.plan_display), to_json(&c.bonus_points),
      to_json(&state), c.pool_mode, c.min_rest_days, c.pool_scheduling_order, c.preemptive_pool_scheduling as i32, c.max_matches_per_day,
    ],
  )
  .map_err(e)?;

  tx.execute("DELETE FROM participants WHERE competition_id = ?1", [&c.id]).map_err(e)?;
  tx.execute("DELETE FROM matches WHERE competition_id = ?1", [&c.id]).map_err(e)?;

  {
    let mut pins = tx
      .prepare(
        "INSERT INTO participants (id, competition_id, code, last_name, first_name, section_id, class_name, label, level, forfeit, bonus_points)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
      )
      .map_err(e)?;
    for p in &data.participants {
      pins
        .execute(params![
          p.id, c.id, p.code, p.last_name, p.first_name, p.section_id, p.class_name, p.label,
          p.level, p.forfeit.unwrap_or(false) as i32, p.bonus_points,
        ])
        .map_err(e)?;
    }

    let mut mins = tx
      .prepare(
        "INSERT INTO matches (id, competition_id, stage, participant_a_id, participant_b_id, scores_part1_a, scores_part1_b,
           score_part2_a, score_part2_b, factor_a, factor_b, forfeit_a, forfeit_b, final_score_a, final_score_b, is_done, scheduled_day, scheduled_time, validated_at, bonus_points_a, bonus_points_b)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)",
      )
      .map_err(e)?;
    for m in &data.matches {
      mins
        .execute(params![
          m.id, c.id, m.stage, m.participant_a_id, m.participant_b_id,
          to_json(&m.scores_part1_a), to_json(&m.scores_part1_b),
          m.score_part2_a, m.score_part2_b, m.factor_a, m.factor_b,
          m.forfeit_a as i32, m.forfeit_b as i32, m.final_score_a, m.final_score_b,
          m.is_done as i32, m.scheduled_day, m.scheduled_time, m.validated_at, m.bonus_points_a, m.bonus_points_b,
        ])
        .map_err(e)?;
    }
  }

  tx.commit().map_err(e)
}

// ---------------------------------------------------------------------------
// Commandes Tauri (async = exécutées hors du thread de l'interface)
// ---------------------------------------------------------------------------

fn lock<'a>(db: &'a State<'_, Db>) -> Result<std::sync::MutexGuard<'a, Connection>, String> {
  db.0.lock().map_err(|_| "Base de données indisponible (verrou empoisonné)".to_string())
}

#[tauri::command]
pub async fn load_all(db: State<'_, Db>) -> Result<Vec<CompetitionData>, String> {
  let conn = lock(&db)?;
  load_all_inner(&conn)
}

#[tauri::command]
pub async fn save_competition_data(db: State<'_, Db>, data: CompetitionData) -> Result<(), String> {
  let mut conn = lock(&db)?;
  save_inner(&mut conn, &data)
}

#[tauri::command]
pub async fn delete_competition(db: State<'_, Db>, id: String) -> Result<(), String> {
  let conn = lock(&db)?;
  // Suppression explicite (ne dépend pas uniquement du ON DELETE CASCADE)
  conn.execute("DELETE FROM matches WHERE competition_id = ?1", [&id]).map_err(|e| e.to_string())?;
  conn.execute("DELETE FROM participants WHERE competition_id = ?1", [&id]).map_err(|e| e.to_string())?;
  conn.execute("DELETE FROM competitions WHERE id = ?1", [&id]).map_err(|e| e.to_string())?;
  Ok(())
}

/// Exporte les compétitions choisies dans un fichier SQLite autonome (même schéma que la base).
#[tauri::command]
pub async fn export_competitions(db: State<'_, Db>, ids: Vec<String>, destination: String) -> Result<usize, String> {
  let dest = Path::new(&destination);
  if dest == db.1.as_path() {
    return Err("Choisissez un autre fichier que la base de l'application.".into());
  }
  let selected: Vec<CompetitionData> = {
    let conn = lock(&db)?;
    load_all_inner(&conn)?
      .into_iter()
      .filter(|d| ids.contains(&d.competition.id))
      .collect()
  };
  if selected.is_empty() {
    return Err("Aucune compétition à exporter.".into());
  }
  // L'utilisateur a confirmé l'écrasement dans la boîte « Enregistrer sous »
  for suffix in ["", "-wal", "-shm", "-journal"] {
    let f = format!("{destination}{suffix}");
    if Path::new(&f).exists() {
      fs::remove_file(&f).map_err(|e| e.to_string())?;
    }
  }
  let mut out = Connection::open(dest).map_err(|e| e.to_string())?;
  init_schema(&out)?;
  for d in &selected {
    save_inner(&mut out, d)?;
  }
  Ok(selected.len())
}

/// Lit les compétitions d'un fichier exporté (le fichier d'origine n'est jamais modifié : on travaille sur une copie).
#[tauri::command]
pub async fn read_competitions_file(source: String) -> Result<Vec<CompetitionData>, String> {
  if !Path::new(&source).exists() {
    return Err(format!("Fichier introuvable : {source}"));
  }
  let tmp = std::env::temp_dir().join(format!("rutc-import-{}.db", std::process::id()));
  fs::copy(&source, &tmp).map_err(|e| e.to_string())?;
  let result = (|| -> Result<Vec<CompetitionData>, String> {
    let invalid = || "Ce fichier n'est pas une base RUTC valide.".to_string();
    {
      let probe = Connection::open(&tmp).map_err(|_| invalid())?;
      let tables: i64 = probe
        .query_row(
          "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name IN ('competitions', 'participants', 'matches')",
          [],
          |r| r.get(0),
        )
        .map_err(|_| invalid())?;
      if tables != 3 {
        return Err(invalid());
      }
    }
    let conn = open(&tmp)?; // applique aussi la migration des anciens fichiers
    load_all_inner(&conn)
  })();
  for suffix in ["", "-wal", "-shm"] {
    let _ = fs::remove_file(format!("{}{suffix}", tmp.display()));
  }
  result
}

/// Écrit un fichier choisi par l'utilisateur (export Excel, etc.).
#[tauri::command]
pub async fn write_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
  fs::write(&path, bytes).map_err(|e| format!("Écriture impossible : {e}"))
}
