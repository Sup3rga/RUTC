import { invoke } from '@tauri-apps/api/core'
import type { CompetitionData } from '@/types'

/* ------------------------------------------------------------------ */
/*  Authentification persistante (localStorage, survit à la fermeture) */
/* ------------------------------------------------------------------ */

const AUTH_KEY = 'rutc.auth'

export function getAuth(): boolean {
  return localStorage.getItem(AUTH_KEY) === '1'
}

export function setAuth(value: boolean) {
  localStorage.setItem(AUTH_KEY, value ? '1' : '0')
}

/* ------------------------------------------------------------------ */
/*  SQLite (via les commandes Rust)                                    */
/*  Les objets sont envoyés tels quels : Rust utilise les mêmes noms   */
/*  (camelCase) que les types TypeScript. Les arguments simples sont   */
/*  aussi en camelCase côté JS (Tauri les convertit en snake_case).    */
/* ------------------------------------------------------------------ */

/** Remplace NaN / Infinity par 0 (JSON les transformerait en null et Rust refuserait le nombre). */
const clean = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'number' && !Number.isFinite(v) ? 0 : v)))

export function dbLoadAll(): Promise<CompetitionData[]> {
  return invoke('load_all')
}

/** Enregistre une compétition complète (participants, matchs, pools…) en une seule transaction. */
export async function dbSaveCompetitionData(data: CompetitionData): Promise<void> {
  await invoke('save_competition_data', { data: clean(data) })
}

export async function dbDeleteCompetition(id: string): Promise<void> {
  await invoke('delete_competition', { id })
}

/** Exporte les compétitions `ids` dans un fichier SQLite (écrase `destination`). Retourne le nombre exporté. */
export function dbExportCompetitions(ids: string[], destination: string): Promise<number> {
  return invoke('export_competitions', { ids, destination })
}

/** Lit les compétitions d'un fichier exporté, sans rien modifier. */
export function dbReadCompetitionsFile(source: string): Promise<CompetitionData[]> {
  return invoke('read_competitions_file', { source })
}

/** Écrit un fichier à l'emplacement choisi par l'utilisateur. */
export async function writeFileBytes(path: string, bytes: Uint8Array): Promise<void> {
  await invoke('write_file', { path, bytes: Array.from(bytes) })
}
