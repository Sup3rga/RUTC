// Protocole de la saisie à distance : types partagés entre l'application bureau et la page mobile.
// IMPORTANT : le facteur (et tout total calculé, qui permettrait de le deviner) ne figure JAMAIS ici.

export interface RemoteSide {
  name: string
  /** Trois scores de la partie 1. */
  p1: (number | null)[]
  p2: number | null
  forfeit: boolean
}
export interface RemoteTimer { part: 1 | 2; running: boolean; left: number }
export interface RemoteLock { clientId: string; name: string }

export interface RemoteMatch {
  id: string
  title: string
  day: string
  time: string
  done: boolean
  playable: boolean
  /** Durées des parties (secondes). */
  part1: number
  part2: number
  timer: RemoteTimer | null
  /** Appareil qui saisit actuellement ce match (null = libre). */
  lock: RemoteLock | null
  a: RemoteSide
  b: RemoteSide
}

export interface RemoteSnapshot {
  v: 1
  competitionId: string
  competitionName: string
  today: string
  matches: RemoteMatch[]
}

/** Identité de l'appareil, jointe à chaque commande. */
interface Who { clientId: string; clientName: string }
interface OnMatch extends Who { competitionId: string; matchId: string }

export type RemoteCommand =
  | (OnMatch & { type: 'lock' })     // prend (ou renouvelle) le verrou du match
  | (OnMatch & { type: 'unlock' })   // libère le verrou
  | (OnMatch & { type: 'setScore'; side: 'A' | 'B'; field: 'p1' | 'p2'; index?: number; value: number | null })
  | (OnMatch & { type: 'timer'; action: 'start' | 'pause' | 'resume' | 'stopSound'; part?: 1 | 2 })
  | (OnMatch & { type: 'validate' })

/** Durée de vie d'un verrou sans signe de vie de l'appareil (la page mobile le renouvelle toutes les 10 s). */
export const LOCK_TTL_MS = 30_000
