// Matchs amicaux : stockés à part (`data.friendlyMatches`) pour que le moteur de compétition (pools, étapes, classements,
// bonus, rapports) ne les voie jamais. Ce fichier regroupe tout ce qui les distingue des matchs officiels.
import type { CompetitionData, FriendlyOptions, Match } from '@/types'
import { currentDate } from '@/lib/dates'
import { participantFullName } from './labels'

export const FRIENDLY_STAGE = 'friendly'
const generateId = () => Math.random().toString(36).slice(2, 9)

export const DEFAULT_FRIENDLY_OPTIONS: FriendlyOptions = { enabled: true, part1DurationSeconds: 180, part2DurationSeconds: 120, part1SessionSeconds: 30 }

/** Réglages effectifs (valeurs par défaut pour les anciennes compétitions). */
export const friendlyOptionsOf = (data: CompetitionData): FriendlyOptions => ({ ...DEFAULT_FRIENDLY_OPTIONS, ...(data.friendlyOptions || {}) })

/** Tous les matchs : officiels puis amicaux. */
export const allMatches = (data: CompetitionData): Match[] => [...data.matches, ...(data.friendlyMatches || [])]

export const findAnyMatch = (data: CompetitionData | undefined, id: string): Match | undefined =>
  data ? data.matches.find((m) => m.id === id) || (data.friendlyMatches || []).find((m) => m.id === id) : undefined

/** Nom complet d'un côté du match (libre pour un match amical, sinon celui du participant). */
export const sideName = (data: CompetitionData, match: Match, side: 'A' | 'B'): string =>
  match.friendly ? ((side === 'A' ? match.nameA : match.nameB) || '—') : participantFullName(data, side === 'A' ? match.participantAId : match.participantBId)

/** Nom complet valide : au moins deux mots, sans caractère de contrôle. Retourne '' si invalide. */
export function cleanFullName(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) : ''
  return text.split(' ').filter((w) => w.length >= 1).length >= 2 ? text : ''
}

const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Crée un match amical (ajouté à `data.friendlyMatches`). */
export function addFriendlyMatch(data: CompetitionData, nameA: string, nameB: string, day = currentDate(), time = nowTime()): Match {
  const match: Match = {
    id: generateId(), stage: FRIENDLY_STAGE, participantAId: '', participantBId: '', friendly: true, nameA, nameB,
    scoresPart1A: [null, null, null], scoresPart1B: [null, null, null], scorePart2A: null, scorePart2B: null,
    factorA: 1, factorB: 1, forfeitA: false, forfeitB: false, finalScoreA: 0, finalScoreB: 0, isDone: false,
    scheduledDay: day, scheduledTime: time,
  }
  data.friendlyMatches = [...(data.friendlyMatches || []), match]
  return match
}

/** Résultat d'un match terminé : le côté gagnant ou l'égalité. Forfait : le forfaitaire perd. */
export function matchOutcome(data: CompetitionData, match: Match): 'A' | 'B' | 'draw' {
  if (match.forfeitA && !match.forfeitB) return 'B'
  if (match.forfeitB && !match.forfeitA) return 'A'
  if (match.forfeitA && match.forfeitB) return 'draw'
  const diff = match.finalScoreA - match.finalScoreB
  if (Math.abs(diff) < 1e-9) return 'draw'
  return diff > 0 ? 'A' : 'B'
}
