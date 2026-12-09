// Protocole de la saisie à distance : types partagés entre l'application bureau et la page mobile.
// IMPORTANT : le facteur (et tout total calculé, qui permettrait de le deviner) ne figure JAMAIS ici.

export interface RemoteSide {
  name: string
  /** Trois scores de la partie 1. */
  p1: (number | null)[]
  p2: number | null
  forfeit: boolean
}
/**
 * `left` / `prep` : secondes mesurées À LA CONSTRUCTION de l'instantané (donc périmées dès qu'il est relu plus tard).
 * `endAt` : heure de fin (ms, horloge du bureau) quand le minuteur tourne, sinon null.
 * `prepAt` : heure de départ (ms, horloge du bureau) pendant le compte à rebours de préparation, sinon null.
 * Les postes se servent de `endAt` / `prepAt` (valeurs absolues, jamais périmées) avec le décalage d'horloge mesuré via l'en-tête `x-server-time`.
 */
export interface RemoteTimer { part: 1 | 2; running: boolean; left: number; prep?: number | null; endAt?: number | null; prepAt?: number | null }
export interface RemoteLock { clientId: string; name: string }
/** Place prise par un poste participant (application RUTC Station) sur un côté du match. */
export interface RemoteSeat { clientId: string; name: string }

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
  /** Postes participants installés sur ce match (null = nom encore libre). Indépendant du verrou de saisie. */
  seats?: { A: RemoteSeat | null; B: RemoteSeat | null }
  /** Partie lancée (minuteur démarré, en préparation ou entamé) : les postes ne peuvent plus changer de nom. */
  started?: boolean
  /** Durée imposée d'une séance Monkeytype en partie 1 (secondes, 0 = pas de contrôle). */
  sessionSeconds?: number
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
  | (OnMatch & { type: 'timer'; action: 'start' | 'pause' | 'resume' | 'stopSound' | 'show' | 'hide' | 'reset'; part?: 1 | 2 })
  | (OnMatch & { type: 'validate' })
  // Commandes des postes participants (jeton « station » uniquement) : elles ne prennent JAMAIS le verrou de saisie.
  | (OnMatch & { type: 'stationSeat'; side: 'A' | 'B' })    // choisit son nom (le renouvelle toutes les 10 s)
  | (OnMatch & { type: 'stationUnseat'; side: 'A' | 'B' })  // change de nom (refusé une fois la partie lancée)
  | (OnMatch & { type: 'stationScore'; side: 'A' | 'B'; field: 'p1' | 'p2'; index?: number; value: number; testMode?: string; testSeconds?: number })

/** Durée de vie d'un verrou sans signe de vie de l'appareil (la page mobile le renouvelle toutes les 10 s). */
export const LOCK_TTL_MS = 30_000
