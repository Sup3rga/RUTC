// Planification automatique des matchs sur les jours disponibles.
import type { CompetitionData } from '@/types'
import { availableDays, currentDate } from '../dates'

/**
 * Donne un jour à chaque match non terminé et non planifié.
 * Règles : max `perDay` matchs par jour ; un participant ne joue qu'un match par
 * jour ; et un match qui suit un autre (montée, finale...) a lieu un autre jour.
 * Retourne le nombre de matchs qui n'ont pas pu être placés.
 */
export function planMatches(data: CompetitionData, maxMatchesPerDay: number): number {
  const startFrom = currentDate() > data.competition.startDate ? currentDate() : data.competition.startDate
  const playableDays = availableDays(data.competition).filter((day) => day >= startFrom)

  const matchesPerDay: Record<string, number> = {}
  const busyParticipants: Record<string, Set<string>> = {}
  const lastPlayDay: Record<string, string> = {} // dernier jour joué par participant

  data.matches.filter((m) => m.scheduledDay).forEach((match) => {
    matchesPerDay[match.scheduledDay!] = (matchesPerDay[match.scheduledDay!] || 0) + 1
    ;(busyParticipants[match.scheduledDay!] ||= new Set()).add(match.participantAId).add(match.participantBId)
    for (const id of [match.participantAId, match.participantBId]) {
      if (!lastPlayDay[id] || match.scheduledDay! > lastPlayDay[id]) lastPlayDay[id] = match.scheduledDay!
    }
  })

  let unplaced = 0
  data.matches.filter((m) => !m.isDone && !m.scheduledDay).forEach((match) => {
    const previousDay = [lastPlayDay[match.participantAId], lastPlayDay[match.participantBId]]
      .filter(Boolean)
      .sort()
      .pop() || ''

    const day = playableDays.find(
      (x) =>
        x > previousDay &&
        (matchesPerDay[x] || 0) < maxMatchesPerDay &&
        !busyParticipants[x]?.has(match.participantAId) &&
        !busyParticipants[x]?.has(match.participantBId),
    )

    if (!day) {
      unplaced++
      return
    }

    match.scheduledDay = day
    matchesPerDay[day] = (matchesPerDay[day] || 0) + 1
    ;(busyParticipants[day] ||= new Set()).add(match.participantAId).add(match.participantBId)
    lastPlayDay[match.participantAId] = lastPlayDay[match.participantBId] = day
  })
  return unplaced
}
