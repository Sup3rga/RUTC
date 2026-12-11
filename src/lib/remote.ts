// Saisie des scores à distance (côté application bureau).
// - Diffuse l'état des matchs du jour vers le serveur Rust (qui le renvoie aux téléphones).
// - Applique les commandes reçues des téléphones avec le MÊME code que l'écran Matchs (scoring + validation).
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { AppState, CompetitionData, Match } from '@/types'
import { competitionStore, liveMatchStore, updateActiveCompetition } from '@/lib/store'
import { currentDate } from '@/lib/dates'
import { stopAllSounds } from '@/lib/sound'
import { calculateMatchScores } from '@/lib/engine/scoring'
import { isMatchPlayable, validateMatch } from '@/lib/engine/validate'
import { lockOf, releaseLock, claimLock, subscribeLocks, sweepLocks } from '@/lib/remoteLocks'
import { seatOf, claimSeat, releaseSeat, releaseMatchSeats, subscribeSeats, sweepSeats } from '@/lib/remoteSeats'
import { startMatchTimer, activatePreparedTimers } from '@/lib/matchTimer'
import type { RemoteCommand, RemoteMatch, RemoteSide, RemoteSnapshot, RemoteTimer } from '@/lib/remoteProtocol'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { findParticipantRule } from '@/lib/engine/groups'
import { addFriendlyMatch, allMatches, cleanFullName, findAnyMatch, friendlyOptionsOf, matchOutcome, sideName } from '@/lib/engine/friendly'
import { clearLobby, friendlySnapshot, invite, joinLobby, leaveLobby, respond, subscribeFriendly, sweepFriendly } from '@/lib/remoteFriendly'

/* ------------------------------ commandes Rust ------------------------------ */

export interface RemoteLink { kind: 'local' | 'public'; label: string; url: string; qr: string }
export interface RemoteInfo {
  permanentEnabled: boolean
  running: boolean
  port: number | null
  clients: number
  hasSnapshot: boolean
  publicUrl: string
  links: RemoteLink[]
  permanentLinks: RemoteLink[]
  error: string
}

export const remoteInfo = (): Promise<RemoteInfo> => invoke('remote_info')
export const remoteStart = (): Promise<RemoteInfo> => invoke('remote_start')
export const remoteSetEnabled = (enabled: boolean): Promise<RemoteInfo> => invoke('remote_set_enabled', { enabled })
export const remoteRegenerateToken = (): Promise<RemoteInfo> => invoke('remote_regenerate_token')
export const remoteSetPublicUrl = (url: string): Promise<RemoteInfo> => invoke('remote_set_public_url', { url })

/* ------------------------------ instantané ------------------------------ */

const round1 = (n: number) => Math.round((n || 0) * 10) / 10

/** Durée (secondes) d'une partie d'un match, selon la catégorie (mêmes valeurs par défaut que l'écran Matchs). */
function partDuration(data: CompetitionData, match: Match, part: 1 | 2): number {
  if (match.friendly) { const o = friendlyOptionsOf(data); return part === 1 ? o.part1DurationSeconds : o.part2DurationSeconds }
  const participantA = data.participants.find((p) => p.id === match.participantAId)
  const rule = participantA ? findParticipantRule(data, participantA) : undefined
  return part === 1 ? rule?.part1DurationSeconds ?? 180 : rule?.part2DurationSeconds ?? 120
}

/** Durée imposée de chaque séance Monkeytype en partie 1 (secondes ; 0 = pas de contrôle). */
function sessionSecondsOf(data: CompetitionData, match: Match): number {
  if (match.friendly) return Math.max(0, Math.round(friendlyOptionsOf(data).part1SessionSeconds))
  const participantA = data.participants.find((p) => p.id === match.participantAId)
  const rule = participantA ? findParticipantRule(data, participantA) : undefined
  return Math.max(0, Math.round(rule?.part1SessionSeconds ?? 0))
}

/** Partie lancée : minuteur démarré, en préparation, entamé (même en pause) ou passé en partie 2. Un « Réinitialiser » repasse à false. */
function isMatchStarted(data: CompetitionData, match: Match): boolean {
  const t = liveMatchStore.get().matchTimers[match.id]
  if (!t) return false
  return !!(t.isRunning || t.prepUntil || t.part === 2 || t.remainingSeconds < partDuration(data, match, 1) - 0.5)
}

/** Le minuteur accepte-t-il encore un score ? (en cours, ou terminé depuis moins de 15 s : le temps de cliquer sur Valider) */
function timerAcceptsScores(t: any): boolean {
  if (!t || t.prepUntil) return false
  return t.isRunning ? Date.now() <= t.endTime + 15_000 : t.remainingSeconds > 0
}

/** Données minimales affichées sur le téléphone : matchs jouables aujourd'hui (ou en retard) et terminés aujourd'hui.
 *  Aucun facteur ni total n'est transmis. */
export function buildRemoteSnapshot(state: AppState): RemoteSnapshot {
  const data = state.competitions[state.currentCompetitionId]
  const today = currentDate()
  if (!data) return { v: 1, competitionId: '', competitionName: '', today, matches: [], friendly: friendlySnapshot(false) }

  const side = (match: Match, s: 'A' | 'B'): RemoteSide => {
    const a = s === 'A'
    return {
      name: sideName(data, match, s),
      p1: [0, 1, 2].map((i) => (a ? match.scoresPart1A : match.scoresPart1B)[i] ?? null),
      p2: (a ? match.scorePart2A : match.scorePart2B) ?? null,
      forfeit: a ? match.forfeitA : match.forfeitB,
    }
  }
  // Minuteur du match (le même que sur l'écran de présentation) : secondes restantes mesurées maintenant.
  const timerOf = (matchId: string): RemoteTimer | null => {
    const t = liveMatchStore.get().matchTimers[matchId]
    if (!t) return null
    return {
      part: t.part === 2 ? 2 : 1,
      running: !!t.isRunning,
      left: round1(t.isRunning ? Math.max(0, (t.endTime - Date.now()) / 1000) : t.remainingSeconds),
      prep: t.prepUntil ? round1(Math.max(0, (t.prepUntil - Date.now()) / 1000)) : null,
      endAt: t.isRunning ? Math.round(t.endTime) : null,
      prepAt: t.prepUntil ? Math.round(t.prepUntil) : null,
    }
  }

  const seatInfo = (matchId: string, s: 'A' | 'B') => { const seat = seatOf(matchId, s); return seat ? { clientId: seat.clientId, name: seat.name } : null }

  const matches = allMatches(data)
    .filter((m) => m.scheduledDay && m.scheduledDay <= today && (!m.isDone || m.scheduledDay === today || m.validatedAt === today))
    .sort((x, y) => (x.scheduledDay! + (x.scheduledTime || '11:40')).localeCompare(y.scheduledDay! + (y.scheduledTime || '11:40')) || x.id.localeCompare(y.id))
    .slice(0, 200)
    .map((m): RemoteMatch => {
      const lock = lockOf(m.id)
      return {
        id: m.id,
        title: stageDescription(data, m.stage) + (m.friendly ? '' : legLabel(data, m)),
        day: m.scheduledDay!,
        time: m.scheduledTime || '11:40',
        done: m.isDone,
        playable: isMatchPlayable(m),
        part1: partDuration(data, m, 1),
        part2: partDuration(data, m, 2),
        timer: timerOf(m.id),
        lock: lock ? { clientId: lock.clientId, name: lock.name } : null,
        seats: { A: seatInfo(m.id, 'A'), B: seatInfo(m.id, 'B') },
        started: isMatchStarted(data, m),
        sessionSeconds: sessionSecondsOf(data, m),
        friendly: !!m.friendly,
        result: m.isDone ? matchOutcome(data, m) : null,
        a: side(m, 'A'),
        b: side(m, 'B'),
      }
    })

  return { v: 1, competitionId: data.competition.id, competitionName: data.competition.name, today, matches, friendly: friendlySnapshot(friendlyOptionsOf(data).enabled) }
}

/* ------------------------------ commandes des téléphones ------------------------------ */

const isScore = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000)
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : '')

/** Commandes des postes participants : ne prennent JAMAIS le verrou ; chaque poste n'agit que sur SA place. */
function applyStationCommand(command: any, match: Match, data: CompetitionData, clientId: string) {
  const side = command.side
  if (side !== 'A' && side !== 'B') return
  if (!isMatchPlayable(match) || (side === 'A' ? match.forfeitA : match.forfeitB)) return publishNow()

  if (command.type === 'stationSeat') {
    // Le nom enregistré est celui du match (jamais celui envoyé par le poste). Premier arrivé, premier servi.
    claimSeat(match.id, side, clientId, sideName(data, match, side))
    return publishNow()
  }
  const seat = seatOf(match.id, side)
  if (!seat || seat.clientId !== clientId) return publishNow()

  if (command.type === 'stationUnseat') {
    if (!isMatchStarted(data, match)) releaseSeat(match.id, side, clientId) // partie lancée : changement refusé
    return publishNow()
  }

  // stationScore : le temps doit courir, et la partie correspondre au champ.
  const { field, index, value } = command
  if (typeof value !== 'number' || !isScore(value)) return
  const t = liveMatchStore.get().matchTimers[match.id]
  if (!timerAcceptsScores(t)) return publishNow()
  if (field === 'p1') {
    if (t.part !== 1 || !(Number.isInteger(index) && index >= 0 && index <= 2)) return
    const required = sessionSecondsOf(data, match)
    if (required > 0 && !(command.testMode === 'time' && command.testSeconds === required)) return publishNow()
  } else if (field === 'p2') {
    if (t.part !== 2) return publishNow()
  } else return
  updateActiveCompetition((d) => {
    const target = findAnyMatch(d, match.id)
    if (!target || !isMatchPlayable(target)) return
    if (field === 'p1') {
      const scores = side === 'A' ? target.scoresPart1A : target.scoresPart1B
      if (scores[index] != null) return // une case déjà remplie n'est jamais écrasée par un poste
      scores[index] = value
    } else {
      if ((side === 'A' ? target.scorePart2A : target.scorePart2B) != null) return
      if (side === 'A') target.scorePart2A = value
      else target.scorePart2B = value
    }
    calculateMatchScores(target)
  })
}

/** Salle d'attente des matchs amicaux : inscription, invitation, réponse. Refusé si l'option est désactivée sur le Manager. */
function applyFriendlyCommand(command: any, clientId: string, clientName: string) {
  const state = competitionStore.get()
  const data = state.competitions[state.currentCompetitionId]
  if (clientId.length < 8 || !data || command.competitionId !== state.currentCompetitionId) return publishNow()
  if (!friendlyOptionsOf(data).enabled) { clearLobby(); return publishNow() }

  if (command.type === 'stationFriendlyJoin') {
    const fullName = cleanFullName(command.fullName || clientName)
    if (fullName) joinLobby(clientId, fullName)
  } else if (command.type === 'stationFriendlyLeave') {
    leaveLobby(clientId)
  } else if (command.type === 'stationFriendlyInvite') {
    if (typeof command.targetId === 'string') invite(clientId, command.targetId)
  } else if (command.type === 'stationFriendlyRespond') {
    const pair = typeof command.inviteId === 'string' ? respond(command.inviteId, clientId, command.accept === true) : null
    if (pair) {
      // Accepté : le match amical est créé pour aujourd'hui, les deux postes y sont installés d'office (A = invitant, B = invité).
      let created: Match | null = null
      updateActiveCompetition((d) => { created = addFriendlyMatch(d, pair.from.name, pair.to.name) })
      if (created) {
        claimSeat((created as Match).id, 'A', pair.from.clientId, pair.from.name)
        claimSeat((created as Match).id, 'B', pair.to.clientId, pair.to.name)
      }
    }
  }
  publishNow()
}

function applyCommand(input: RemoteCommand) {
  const command = input as any // les commandes « amicales » n'ont pas de matchId : chaque branche contrôle ses champs
  const state = competitionStore.get()
  const clientId = clean(command?.clientId, 64)
  const clientName = clean(command?.clientName, 40) || 'Appareil'
  // Matchs amicaux des postes (salle d'attente) : ne portent sur aucun match existant.
  if (typeof command.type === 'string' && command.type.startsWith('stationFriendly')) return applyFriendlyCommand(command, clientId, clientName)
  // Compétition changée entre-temps sur le bureau, ou commande mal formée : on ignore (l'instantané à jour est rediffusé).
  if (!command.matchId || clientId.length < 8 || command.competitionId !== state.currentCompetitionId) return publishNow()
  const data = state.competitions[state.currentCompetitionId]
  const match = findAnyMatch(data, command.matchId)
  if (!match) return publishNow()

  if (typeof command.type === 'string' && command.type.startsWith('station')) return applyStationCommand(command, match, data, clientId)
  if (command.type === 'unlock') { releaseLock(match.id, clientId); return }
  // Toute autre commande exige le verrou : pris s'il est libre, refusé s'il appartient à un autre appareil.
  if (!isMatchPlayable(match) || !claimLock(match.id, clientId, clientName)) return publishNow()
  if (command.type === 'lock') return publishNow()

  if (command.type === 'setScore') {
    const { side, field, index, value } = command
    if ((side !== 'A' && side !== 'B') || !isScore(value)) return
    // Le facteur n'est modifiable que sur le bureau : tout autre champ que p1 / p2 est refusé.
    if (field !== 'p1' && field !== 'p2') return
    if (field === 'p1' && !(Number.isInteger(index) && index! >= 0 && index! <= 2)) return
    updateActiveCompetition((d) => {
      const target = findAnyMatch(d, match.id)
      if (!target || !isMatchPlayable(target)) return
      if (side === 'A' ? target.forfeitA : target.forfeitB) return
      if (field === 'p1') (side === 'A' ? target.scoresPart1A : target.scoresPart1B)[index!] = value
      else if (side === 'A') target.scorePart2A = value
      else target.scorePart2B = value
      calculateMatchScores(target)
    })
  } else if (command.type === 'timer') {
    const id = match.id
    if (command.action === 'stopSound') { stopAllSounds(); return }
    if (command.action === 'show') {
      // Comme « Diffuser » sur le bureau : le match apparaît sur l'écran de présentation (sans toucher à un minuteur déjà présent).
      liveMatchStore.set((live) => {
        if (!live.matchTimers[id]) live.matchTimers[id] = { part: 1, isRunning: false, endTime: 0, remainingSeconds: partDuration(data, match, 1) }
      })
      return
    }
    if (command.action === 'hide') {
      // Comme « Retirer de l'écran » sur le bureau.
      stopAllSounds()
      liveMatchStore.set((live) => { delete live.matchTimers[id] })
      return
    }
    if (command.action === 'reset') {
      // Comme « Réinitialiser » sur le bureau, pour la partie demandée (1 par défaut) ; seulement si le match est à l'écran.
      const part = command.part === 2 ? 2 : 1
      stopAllSounds()
      liveMatchStore.set((live) => {
        const t = live.matchTimers[id]
        if (!t) return
        delete t.prepUntil
        t.part = part
        t.isRunning = false
        t.remainingSeconds = partDuration(data, match, part)
      })
      return
    }
    if (command.action === 'start' && (command.part === 1 || command.part === 2)) {
      // Lance la partie demandée depuis le début (équivaut à « Partie N » + « Démarrer » sur le bureau).
      const seconds = partDuration(data, match, command.part)
      const part = command.part
      stopAllSounds()
      liveMatchStore.set((live) => { live.matchTimers[id] = { part, isRunning: false, endTime: 0, remainingSeconds: seconds } })
      startMatchTimer(id, seconds) // 5 s de préparation d'abord si des postes participants sont installés
    } else if (command.action === 'pause') {
      liveMatchStore.set((live) => {
        const t = live.matchTimers[id]
        if (t) delete t.prepUntil
        if (t?.isRunning) { t.remainingSeconds = Math.max(0, (t.endTime - Date.now()) / 1000); t.isRunning = false }
      })
    } else if (command.action === 'resume') {
      const t = liveMatchStore.get().matchTimers[id]
      if (t) startMatchTimer(id, partDuration(data, match, t.part === 2 ? 2 : 1))
    }
  } else if (command.type === 'validate') {
    // Comme sur l'écran Matchs : le minuteur s'arrête et le son est coupé.
    liveMatchStore.set((live) => {
      const timer = live.matchTimers[match.id]
      if (timer?.isRunning) { timer.remainingSeconds = Math.max(0, (timer.endTime - Date.now()) / 1000); timer.isRunning = false }
    })
    stopAllSounds()
    updateActiveCompetition((d) => { validateMatch(d, match.id) })
    releaseLock(match.id)
  }
}

/* ------------------------------ pont ------------------------------ */

let timer: ReturnType<typeof setTimeout> | undefined
let ready = false

function publishNow() {
  clearTimeout(timer)
  if (!ready) return
  // Match terminé : les noms des postes sont libérés.
  const current = competitionStore.get()
  const active = current.competitions[current.currentCompetitionId]
  if (active) allMatches(active).forEach((m) => { if (m.isDone) releaseMatchSeats(m.id) })
  invoke('remote_publish', { snapshot: buildRemoteSnapshot(competitionStore.get()) }).catch(() => {})
}

/** À appeler une seule fois, dans la fenêtre principale uniquement. */
export function startRemoteBridge() {
  listen<RemoteCommand>('remote:command', (event) => {
    try { applyCommand(event.payload) } catch (e) { console.error('Commande distante invalide :', e) }
  }).catch(() => {})

  // Diffusion à chaque changement (regroupée pour ne pas inonder le réseau pendant la frappe).
  const schedule = () => {
    ready = true
    clearTimeout(timer)
    timer = setTimeout(publishNow, 120)
  }
  competitionStore.subscribe(schedule)
  liveMatchStore.subscribe(schedule) // départ / pause du minuteur, y compris depuis le bureau
  subscribeLocks(schedule) // prise / libération d'un verrou
  subscribeSeats(schedule) // nom pris / libéré par un poste participant
  subscribeFriendly(schedule) // salle d'attente des matchs amicaux
  setInterval(activatePreparedTimers, 250) // fin du compte à rebours de préparation : le minuteur démarre
  setInterval(sweepSeats, 5_000) // un poste silencieux perd son nom après 30 s
  setInterval(sweepFriendly, 5_000) // un joueur silencieux quitte la salle d'attente après 30 s
  setInterval(sweepLocks, 5_000) // un téléphone silencieux (batterie, réseau) perd son verrou après 30 s
  // Changement de jour sans autre modification : on republie régulièrement (le serveur ignore les doublons).
  setInterval(publishNow, 30_000)
}
