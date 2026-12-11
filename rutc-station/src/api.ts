// Appels vers la partie Rust de la Station (voir src-tauri/src/main.rs) et types des réponses.
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export interface ServerConfig { configured: boolean; ip: string; port: number }
/** Un côté (A ou B) d'un match jouable aujourd'hui. */
export interface Participant { matchId: string; competitionId: string; side: 'A' | 'B'; name: string; title: string; time: string; taken: boolean; friendly?: boolean }
/** Minuteur du match, tel que publié par le Manager. `endAt` / `prepAt` sont des heures ABSOLUES (horloge du Manager). */
export interface MatchTimer { part: 1 | 2; running: boolean; left: number; prep?: number | null; endAt?: number | null; prepAt?: number | null }
export interface Status {
  name: string; opponentName: string; needsOpponent: boolean; opponentReady: boolean
  seated: boolean; started: boolean; canChange: boolean; done: boolean
  /** Issue du match du point de vue de ce poste (jamais de totaux) ; null tant que le match n'est pas terminé. */
  result: 'win' | 'lose' | 'draw' | null
  friendly: boolean
  timer: MatchTimer | null
  /** Heure du Manager − heure de ce poste (ms) ; null si le Manager ne la fournit pas (ancienne version). */
  clockOffset: number | null
  p1Filled: number; p1Total: number; p2Filled: boolean; sessionSeconds: number
}
export interface CheckResult { ok: boolean; wpm?: number; message?: string }

export const getConfig = () => invoke<ServerConfig>('config')
export const setServer = (ip: string, port: number | null) => invoke<void>('set_server', { ip, port })
export const getParticipants = () => invoke<Participant[]>('participants')
export const seat = (p: Participant) => invoke<void>('seat', { matchId: p.matchId, competitionId: p.competitionId, side: p.side, name: p.name })
export const leave = () => invoke<void>('leave').catch(() => {})
export const setView = (mode: 'full' | 'play') => invoke<void>('set_view', { mode }).catch(() => {})
export const getStatus = () => invoke<Status>('status')
export const check = () => invoke<void>('check')
export const onCheckResult = (fn: (r: CheckResult) => void) => listen<CheckResult>('check:result', (e) => fn(e.payload))

/* ---------- matchs amicaux (salle d'attente) ---------- */
export interface FriendlyPlayer { clientId: string; name: string }
export interface FriendlyInvite { id: string; fromId: string; fromName: string; toId: string; toName: string; status: 'pending' | 'refused' }
export interface FriendlyState {
  /** Option activée sur le Manager (sinon l'onglet « Match amical » est masqué). */
  enabled: boolean
  competitionId: string
  joined: boolean
  /** Autres joueurs en attente. */
  lobby: FriendlyPlayer[]
  incoming: FriendlyInvite[]
  outgoing: FriendlyInvite[]
  /** Match amical créé pour ce poste (invitation acceptée) : à rejoindre. */
  matched: Participant | null
}
export const getFriendly = () => invoke<FriendlyState>('friendly_state')
export const friendlyJoin = (competitionId: string, fullName: string) => invoke<void>('friendly_join', { competitionId, fullName })
export const friendlyLeave = (competitionId: string) => invoke<void>('friendly_leave', { competitionId }).catch(() => {})
export const friendlyInvite = (competitionId: string, targetId: string) => invoke<void>('friendly_invite', { competitionId, targetId })
export const friendlyRespond = (competitionId: string, inviteId: string, accept: boolean) => invoke<void>('friendly_respond', { competitionId, inviteId, accept })
