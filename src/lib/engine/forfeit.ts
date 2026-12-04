// Forfaits : un participant ne peut pas être supprimé une fois la compétition lancée.
// Il peut être déclaré forfait pour un ou tous les matchs à venir.
import type { CompetitionData, Match } from '@/types'
import { calculateMatchScores } from './scoring'

function markForfeit(match: Match, participantId: string, on: boolean) {
  if (match.participantAId === participantId) match.forfeitA = on
  if (match.participantBId === participantId) match.forfeitB = on
  calculateMatchScores(match)
}

/** Matchs à venir (non terminés) d'un participant. */
export const upcomingMatchesOf = (data: CompetitionData, participantId: string) =>
  data.matches.filter((m) => !m.isDone && (m.participantAId === participantId || m.participantBId === participantId))

/**
 * scope = 'all'  : forfait pour tous les matchs à venir (y compris ceux créés plus tard)
 * scope = id     : forfait pour un seul match
 */
export function setParticipantForfeit(data: CompetitionData, participantId: string, scope: string, on: boolean) {
  if (scope === 'all') {
    const participant = data.participants.find((x) => x.id === participantId)
    if (participant) participant.forfeit = on
    upcomingMatchesOf(data, participantId).forEach((match) => markForfeit(match, participantId, on))
  } else {
    const match = data.matches.find((x) => x.id === scope)
    if (match && !match.isDone) markForfeit(match, participantId, on)
  }
}
