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
import type { RemoteCommand, RemoteMatch, RemoteSide, RemoteSnapshot, RemoteTimer } from '@/lib/remoteProtocol'
import { legLabel, participantFullName, stageDescription } from '@/lib/engine/labels'
import { findParticipantRule } from '@/lib/engine/groups'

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
  const participantA = data.participants.find((p) => p.id === match.participantAId)
  const rule = participantA ? findParticipantRule(data, participantA) : undefined
  return part === 1 ? rule?.part1DurationSeconds ?? 180 : rule?.part2DurationSeconds ?? 120
}

/** Données minimales affichées sur le téléphone : matchs jouables aujourd'hui (ou en retard) et terminés aujourd'hui.
 *  Aucun facteur ni total n'est transmis. */
export function buildRemoteSnapshot(state: AppState): RemoteSnapshot {
  const data = state.competitions[state.currentCompetitionId]
  const today = currentDate()
  if (!data) return { v: 1, competitionId: '', competitionName: '', today, matches: [] }

  const side = (match: Match, s: 'A' | 'B'): RemoteSide => {
    const a = s === 'A'
    return {
      name: participantFullName(data, a ? match.participantAId : match.participantBId),
      p1: [0, 1, 2].map((i) => (a ? match.scoresPart1A : match.scoresPart1B)[i] ?? null),
      p2: (a ? match.scorePart2A : match.scorePart2B) ?? null,
      forfeit: a ? match.forfeitA : match.forfeitB,
    }
  }
  // Minuteur du match (le même que sur l'écran de présentation) : secondes restantes mesurées maintenant.
  const timerOf = (matchId: string): RemoteTimer | null => {
    const t = liveMatchStore.get().matchTimers[matchId]
    if (!t) return null
    return { part: t.part === 2 ? 2 : 1, running: !!t.isRunning, left: round1(t.isRunning ? Math.max(0, (t.endTime - Date.now()) / 1000) : t.remainingSeconds) }
  }

  const matches = data.matches
    .filter((m) => m.scheduledDay && m.scheduledDay <= today && (!m.isDone || m.scheduledDay === today || m.validatedAt === today))
    .sort((x, y) => (x.scheduledDay! + (x.scheduledTime || '11:40')).localeCompare(y.scheduledDay! + (y.scheduledTime || '11:40')) || x.id.localeCompare(y.id))
    .slice(0, 200)
    .map((m): RemoteMatch => {
      const lock = lockOf(m.id)
      return {
        id: m.id,
        title: stageDescription(data, m.stage) + legLabel(data, m),
        day: m.scheduledDay!,
        time: m.scheduledTime || '11:40',
        done: m.isDone,
        playable: isMatchPlayable(m),
        part1: partDuration(data, m, 1),
        part2: partDuration(data, m, 2),
        timer: timerOf(m.id),
        lock: lock ? { clientId: lock.clientId, name: lock.name } : null,
        a: side(m, 'A'),
        b: side(m, 'B'),
      }
    })

  return { v: 1, competitionId: data.competition.id, competitionName: data.competition.name, today, matches }
}

/* ------------------------------ commandes des téléphones ------------------------------ */

const isScore = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000)
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : '')

function applyCommand(command: RemoteCommand) {
  const state = competitionStore.get()
  const clientId = clean(command?.clientId, 64)
  const clientName = clean(command?.clientName, 40) || 'Appareil'
  // Compétition changée entre-temps sur le bureau, ou commande mal formée : on ignore (l'instantané à jour est rediffusé).
  if (!command.matchId || clientId.length < 8 || command.competitionId !== state.currentCompetitionId) return publishNow()
  const data = state.competitions[state.currentCompetitionId]
  const match = data?.matches.find((m) => m.id === command.matchId)
  if (!match) return publishNow()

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
      const target = d.matches.find((m) => m.id === match.id)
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
    if (command.action === 'start' && (command.part === 1 || command.part === 2)) {
      // Lance la partie demandée depuis le début (équivaut à « Partie N » + « Démarrer » sur le bureau).
      const seconds = partDuration(data, match, command.part)
      const part = command.part
      stopAllSounds()
      liveMatchStore.set((live) => { live.matchTimers[id] = { part, isRunning: true, endTime: Date.now() + seconds * 1000, remainingSeconds: seconds } })
    } else if (command.action === 'pause') {
      liveMatchStore.set((live) => {
        const t = live.matchTimers[id]
        if (t?.isRunning) { t.remainingSeconds = Math.max(0, (t.endTime - Date.now()) / 1000); t.isRunning = false }
      })
    } else if (command.action === 'resume') {
      liveMatchStore.set((live) => {
        const t = live.matchTimers[id]
        if (t && !t.isRunning && t.remainingSeconds > 0) { t.endTime = Date.now() + t.remainingSeconds * 1000; t.isRunning = true }
      })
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
  setInterval(sweepLocks, 5_000) // un téléphone silencieux (batterie, réseau) perd son verrou après 30 s
  // Changement de jour sans autre modification : on republie régulièrement (le serveur ignore les doublons).
  setInterval(publishNow, 30_000)
}
