// Validation d'un match : calcul final, bonus, passage à l'étape suivante.
// Utilisé par la carte de match (bureau) ET par la saisie à distance (téléphone).
import type { CompetitionData, Match } from '@/types'
import { currentDate } from '@/lib/dates'
import { progressCompetition } from './advance'
import { calculateMatchScores, determineMatchWinner, isDraw } from './scoring'

/** Règle : aucune action sur un match non planifié ou dont le jour est dans le futur. */
export const isMatchLocked = (match: Match) => !match.scheduledDay || match.scheduledDay > currentDate()

/** Un match peut être saisi / validé s'il n'est ni terminé ni verrouillé. */
export const isMatchPlayable = (match: Match) => !match.isDone && !isMatchLocked(match)

/** Valide le match `matchId` (modifie `data` en place). Retourne false si le match n'existe pas ou est déjà terminé. */
export function validateMatch(data: CompetitionData, matchId: string): boolean {
  const friendly = (data.friendlyMatches || []).find((k) => k.id === matchId)
  const target = friendly || data.matches.find((k) => k.id === matchId)
  if (!target || target.isDone) return false
  calculateMatchScores(target)
  target.isDone = true
  target.validatedAt = currentDate()
  // Match amical : hors compétition, ni bonus ni étape suivante.
  if (friendly) return true

  // MCA 3 : bonus. Forfait : le forfaitaire n'a AUCUN bonus, son adversaire reçoit le bonus de victoire (3 par défaut).
  const bonus = data.competition.bonusPoints
  const give = (id: string, points: number) => {
    const participant = data.participants.find((p) => p.id === id)
    if (participant) participant.bonusPoints = (participant.bonusPoints || 0) + points
  }
  target.bonusPointsA = 0
  target.bonusPointsB = 0
  if (target.forfeitA && target.forfeitB) {
    // double forfait : personne ne gagne de bonus
  } else if (target.forfeitA || target.forfeitB) {
    if (target.forfeitA) target.bonusPointsB = bonus.pointsForVictory
    else target.bonusPointsA = bonus.pointsForVictory
  } else if (isDraw(target)) {
    // Match nul : chacun reçoit la moyenne arrondie des points de victoire et de défaite
    const drawPoints = Math.round((bonus.pointsForVictory + bonus.pointsForDefeat) / 2)
    target.bonusPointsA = drawPoints
    target.bonusPointsB = drawPoints
  } else {
    const winnerId = determineMatchWinner(data.participants, target)
    if (winnerId === target.participantAId) {
      target.bonusPointsA = bonus.pointsForVictory
      target.bonusPointsB = bonus.pointsForDefeat
    } else {
      target.bonusPointsB = bonus.pointsForVictory
      target.bonusPointsA = bonus.pointsForDefeat
    }
  }
  give(target.participantAId, target.bonusPointsA)
  give(target.participantBId, target.bonusPointsB)

  progressCompetition(data)
  return true
}

/* ------------------------------------------------------------------ */
/*  Rejouer un match (validé par erreur)                               */
/* ------------------------------------------------------------------ */

const hasProgress = (m: Match) =>
  m.isDone || m.scoresPart1A.some((x) => x !== null) || m.scoresPart1B.some((x) => x !== null) || m.scorePart2A !== null || m.scorePart2B !== null

/**
 * Ce que la validation de ce match a fait naître : étapes suivantes (matchs + vainqueurs), à défaire si on rejoue.
 *  - montée : les matchs suivants de la même étape (ordre de création) ;
 *  - pool : pool des gagnants ; puis qualifié du label, finale de section, ultime finale.
 */
function downstreamOf(data: CompetitionData, match: Match) {
  const parts = match.stage.split('|')
  const suffix = parts[parts.length - 1]
  const winnerKeys = new Set<string>()
  const stages = new Set<string>() // étapes dont les matchs sont supprimés (puis régénérés à la prochaine validation)
  const ultimate = parts[1] + '|u'
  if (suffix === 'm' || suffix === 'w' || suffix.startsWith('p')) {
    const group = parts.slice(0, 3).join('|')
    const final = parts.slice(0, 2).join('|') + '|f'
    winnerKeys.add(match.stage); winnerKeys.add(group + '|L'); winnerKeys.add(final); winnerKeys.add(ultimate)
    stages.add(final); stages.add(ultimate)
    if (suffix.startsWith('p')) { stages.add(group + '|w'); winnerKeys.add(group + '|w') }
  } else if (suffix === 'f') {
    winnerKeys.add(match.stage); winnerKeys.add(ultimate); stages.add(ultimate)
  } else if (suffix === 'u') {
    winnerKeys.add(match.stage)
  }
  const index = data.matches.findIndex((m) => m.id === match.id)
  const laterSameStage = suffix === 'm' ? data.matches.filter((m, i) => i > index && m.stage === match.stage) : []
  const dependents = [...data.matches.filter((m) => stages.has(m.stage)), ...laterSameStage]
  return { winnerKeys, stages, dependents }
}

/** Texte vide = on peut rejouer ; sinon la raison du refus. */
export function replayBlockedReason(data: CompetitionData, match: Match): string {
  if (!match.isDone) return 'Ce match n\'est pas terminé.'
  if (!match.scheduledDay || match.scheduledDay < currentDate()) return 'La date du match est déjà passée : il ne peut plus être rejoué.'
  if (match.friendly) return ''
  if (downstreamOf(data, match).dependents.some(hasProgress)) return 'Les matchs de l\'étape suivante ont déjà commencé : impossible de rejouer celui-ci.'
  return ''
}

/**
 * Rouvre un match validé : il redevient « à jouer » (les scores saisis sont conservés, modifiables), les bonus sont retirés,
 * et les étapes suivantes qui en découlaient (non jouées) sont supprimées puis régénérées à la prochaine validation.
 * Retourne la raison du refus, ou '' si c'est fait.
 */
export function replayMatch(data: CompetitionData, matchId: string): string {
  const match = data.matches.find((m) => m.id === matchId) || (data.friendlyMatches || []).find((m) => m.id === matchId)
  if (!match) return 'Match introuvable.'
  const reason = replayBlockedReason(data, match)
  if (reason) return reason
  if (match.friendly) {
    // Match amical : il suffit de le rouvrir (aucun bonus ni étape suivante).
    match.isDone = false
    match.validatedAt = undefined
    calculateMatchScores(match)
    return ''
  }

  const { winnerKeys, stages, dependents } = downstreamOf(data, match)
  const removed = new Set(dependents.map((m) => m.id))
  data.matches = data.matches.filter((m) => !removed.has(m.id))
  winnerKeys.forEach((key) => { delete data.winners[key] })
  stages.forEach((stage) => { delete data.completedStages[stage] })

  // Retire les bonus attribués à la validation.
  const take = (id: string, points?: number) => {
    const participant = data.participants.find((p) => p.id === id)
    if (participant) participant.bonusPoints = Math.max(0, (participant.bonusPoints || 0) - (points || 0))
  }
  take(match.participantAId, match.bonusPointsA)
  take(match.participantBId, match.bonusPointsB)
  match.bonusPointsA = undefined
  match.bonusPointsB = undefined
  match.isDone = false
  match.validatedAt = undefined
  calculateMatchScores(match)
  return ''
}
