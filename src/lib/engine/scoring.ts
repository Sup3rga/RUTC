// Calcul des scores d'un match et détermination du vainqueur.
import type { Match, Participant } from '@/types'

const toNumbers = (scores: (number | null)[]) => scores.filter((x): x is number => x != null && isFinite(x))
const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)
const bestScores = (allScores: number[], count: number) => [...allScores].sort((x, y) => y - x).slice(0, count)

/**
 * Score d'un participant :
 * moyenne(partie 1) × 0,4 + partie 2 × 0,6 × facteur
 */
function computeParticipantScore(part1Scores: number[], part2Score: number | null, factor: number) {
  return average(part1Scores) * 0.4 + (part2Score || 0) * 0.6 * factor
}

/**
 * Recalcule finalScoreA et finalScoreB.
 * - Cas normal : si un joueur donne moins de 3 scores, on ne retient que les
 *   N meilleurs scores de l'autre (N = plus petit nombre de scores donnés).
 * - Forfait : le forfaitaire a 0 ; l'adversaire joue seul avec ses propres scores.
 */
export function calculateMatchScores(match: Match) {
  const scoresA = toNumbers(match.scoresPart1A)
  const scoresB = toNumbers(match.scoresPart1B)
  const factorA = match.factorA ?? 1
  const factorB = match.factorB ?? 1

  if (match.forfeitA && match.forfeitB) {
    match.finalScoreA = 0
    match.finalScoreB = 0
    return
  }
  if (match.forfeitA) {
    match.finalScoreA = 0
    match.finalScoreB = computeParticipantScore(bestScores(scoresB, 3), match.scorePart2B, factorB)
    return
  }
  if (match.forfeitB) {
    match.finalScoreB = 0
    match.finalScoreA = computeParticipantScore(bestScores(scoresA, 3), match.scorePart2A, factorA)
    return
  }

  const count = Math.min(scoresA.length, scoresB.length, 3)
  match.finalScoreA = computeParticipantScore(bestScores(scoresA, count), match.scorePart2A, factorA)
  match.finalScoreB = computeParticipantScore(bestScores(scoresB, count), match.scorePart2B, factorB)
}

const participantLevel = (participants: Participant[], id: string) =>
  participants.find((p) => p.id === id)?.level || 0

/**
 * Vainqueur : le forfait perd ; sinon score le plus haut ; à égalité, le level le plus élevé.
 */
export function determineMatchWinner(participants: Participant[], match: Match): string {
  if (match.forfeitA && !match.forfeitB) return match.participantBId
  if (match.forfeitB && !match.forfeitA) return match.participantAId
  if (match.finalScoreA > match.finalScoreB) return match.participantAId
  if (match.finalScoreB > match.finalScoreA) return match.participantBId
  return participantLevel(participants, match.participantAId) >= participantLevel(participants, match.participantBId)
    ? match.participantAId
    : match.participantBId
}

export const SCORE_EPSILON = 1e-9

/** Match nul : mêmes scores finaux (et aucun forfait). */
export const isDraw = (match: Match) =>
  !match.forfeitA && !match.forfeitB && Math.abs(match.finalScoreA - match.finalScoreB) < SCORE_EPSILON
