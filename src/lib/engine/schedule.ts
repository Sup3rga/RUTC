// Planification automatique des matchs sur les jours disponibles.
import type { CompetitionData } from '@/types'
import { addDays, availableDays, currentDate } from '../dates'

/** Jours où l'on peut jouer : début..fin sans week-ends ni périodes d'inactivité, à partir d'aujourd'hui. */
export function playableDaysOf(data: CompetitionData): string[] {
  const startFrom = currentDate() > data.competition.startDate ? currentDate() : data.competition.startDate
  return availableDays(data.competition).filter((day) => day >= startFrom)
}

/**
 * Règles de placement : max `perDay` matchs par jour ; un participant ne joue qu'un match par
 * jour ; un match qui suit un autre (montée, finale, retour…) a lieu un autre jour, plus tard ;
 * `rest` = jours de repos minimum : avec 1, un participant a au moins un jour sans match avant le suivant.
 */
export class Scheduler {
  private days: string[]
  private perDay: number
  private rest: number
  private count: Record<string, number> = {}
  private busy: Record<string, Set<string>> = {}
  private last: Record<string, string> = {} // dernier jour joué par participant

  constructor(days: string[], perDay: number, rest = 0) {
    this.days = days
    this.perDay = perDay
    this.rest = Math.max(0, Math.round(rest) || 0)
  }

  private mark(day: string, a: string, b: string) {
    this.count[day] = (this.count[day] || 0) + 1
    ;(this.busy[day] ||= new Set()).add(a).add(b)
    for (const id of [a, b]) if (!this.last[id] || day > this.last[id]) this.last[id] = day
  }

  /** Enregistre un match déjà planifié. */
  seed(day: string, a: string, b: string) { this.mark(day, a, b) }

  /** Fixe le dernier jour joué (ex. : vainqueur virtuel d'une étape, pour les simulations). */
  setLast(id: string, day: string) { if (day) this.last[id] = day }

  /** Premier jour possible pour ce match, ou null s'il n'y en a pas. */
  place(a: string, b: string): string | null {
    const previous = [this.last[a], this.last[b]].filter(Boolean).sort().pop() || ''
    const earliest = previous ? addDays(previous, this.rest + 1) : '' // + jours de repos
    const day = this.days.find((x) => x >= earliest && (this.count[x] || 0) < this.perDay && !this.busy[x]?.has(a) && !this.busy[x]?.has(b))
    if (!day) return null
    this.mark(day, a, b)
    return day
  }
}

/** Calcule (sans rien modifier) le jour de chaque match non terminé et non planifié. */
function planAssignments(data: CompetitionData, perDay: number) {
  const scheduler = new Scheduler(playableDaysOf(data), perDay, data.competition.minRestDays)
  data.matches.filter((m) => m.scheduledDay).forEach((m) => scheduler.seed(m.scheduledDay!, m.participantAId, m.participantBId))

  const assignments: [string, string][] = []
  let unplaced = 0
  data.matches.filter((m) => !m.isDone && !m.scheduledDay).forEach((m) => {
    const day = scheduler.place(m.participantAId, m.participantBId)
    if (day) assignments.push([m.id, day])
    else unplaced++
  })
  return { assignments, unplaced }
}

/**
 * Donne un jour à chaque match non terminé et non planifié.
 * Si les jours disponibles ne suffisent pas, le nombre de matchs par jour est augmenté automatiquement
 * (`autoIncrease`). Retourne le nombre de matchs non placés et le nombre de matchs par jour réellement utilisé.
 */
export function planMatches(data: CompetitionData, maxMatchesPerDay: number, autoIncrease = true) {
  const pending = data.matches.filter((m) => !m.isDone && !m.scheduledDay).length
  let used = maxMatchesPerDay
  let plan = planAssignments(data, used)
  if (autoIncrease) {
    while (plan.unplaced > 0 && used < Math.max(maxMatchesPerDay, pending)) plan = planAssignments(data, ++used)
    if (plan.unplaced > 0) { used = maxMatchesPerDay; plan = planAssignments(data, used) } // impossible : on garde la valeur demandée
  }
  const byId = new Map(data.matches.map((m) => [m.id, m]))
  plan.assignments.forEach(([id, day]) => { byId.get(id)!.scheduledDay = day })
  return { unplaced: plan.unplaced, perDay: used }
}
