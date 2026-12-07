// Planification automatique des matchs sur les jours disponibles.
import type { CompetitionData, MatchLimit } from '@/types'
import { addDays, availableDays, currentDate } from '../dates'
import { buildGroups, findParticipantCategory } from './groups'
import type { Participant } from '@/types'

/** Jours où l'on peut jouer : début..fin sans week-ends ni périodes d'inactivité, à partir d'aujourd'hui. */
export function playableDaysOf(data: CompetitionData): string[] {
  const startFrom = currentDate() > data.competition.startDate ? currentDate() : data.competition.startDate
  return availableDays(data.competition).filter((day) => day >= startFrom)
}

/**
 * Règles de placement : max `perDay` matchs par jour ; un participant ne joue qu'un match par
 * jour ; un match qui suit un autre (montée, finale, retour…) a lieu un autre jour, plus tard ;
 * `rest` = jours de repos minimum : avec 1, un participant a au moins un jour sans match avant le suivant ;
 * `limits` = plafonds de matchs par intervalle de dates (le total d'un intervalle ne dépasse jamais `maxMatches`).
 */
export class Scheduler {
  private days: string[]
  private perDay: number
  private rest: number
  private count: Record<string, number> = {}
  private busy: Record<string, Set<string>> = {}
  private last: Record<string, string> = {} // dernier jour joué par participant
  private limits: MatchLimit[]
  private limitCount: number[] // matchs déjà placés dans chaque intervalle plafonné
  private limitDayCount: Record<string, number>[] // compteurs par date pour les règles quotidiennes / jours choisis

  constructor(days: string[], perDay: number, rest = 0, limits: MatchLimit[] = []) {
    this.days = days
    this.perDay = perDay
    this.rest = Math.max(0, Math.round(rest) || 0)
    this.limits = limits.filter((l) => l.startDate && l.endDate)
    this.limitCount = this.limits.map(() => 0)
    this.limitDayCount = this.limits.map(() => ({}))
  }

  private inLimit = (l: MatchLimit, day: string) => day >= l.startDate && day <= l.endDate

  /** Une règle de plafond est-elle atteinte pour ce jour ? */
  private limitReached(day: string) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
    return this.limits.some((l, i) => {
      if (!this.inLimit(l, day)) return false
      const scope = l.scope || 'interval' // compatibilité avec les anciennes configurations
      if (scope === 'interval') return this.limitCount[i] >= l.maxMatches
      if (scope === 'daily') return (this.limitDayCount[i][day] || 0) >= l.maxMatches
      return (l.weekdays || []).includes(weekday) && (this.limitDayCount[i][day] || 0) >= l.maxMatches
    })
  }

  private mark(day: string, a: string, b: string) {
    this.count[day] = (this.count[day] || 0) + 1
    this.limits.forEach((l, i) => { if (this.inLimit(l, day)) { this.limitCount[i]++; this.limitDayCount[i][day] = (this.limitDayCount[i][day] || 0) + 1 } })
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
    const day = this.days.find((x) => x >= earliest && (this.count[x] || 0) < this.perDay && !this.limitReached(x) && !this.busy[x]?.has(a) && !this.busy[x]?.has(b))
    if (!day) return null
    this.mark(day, a, b)
    return day
  }
}

/** Calcule (sans rien modifier) le jour de chaque match non terminé et non planifié. */
function planAssignments(data: CompetitionData, perDay: number) {
  const scheduler = new Scheduler(playableDaysOf(data), perDay, data.competition.minRestDays, data.matchLimits || [])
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

/** Calcule le niveau moyen d'un pool de participants. */
function poolAverageLevel(pool: string[], participants: Participant[]): number {
  if (pool.length === 0) return 0
  const levels = pool.map((id) => {
    const p = participants.find((x) => x.id === id)
    return p ? p.level : 0
  })
  return levels.reduce((sum, val) => sum + val, 0) / levels.length
}

/** Planifie le premier match de chaque pool dans l'ordre spécifié.
 *  L'ordre peut être 'ascending' (niveaux élevés d'abord), 'descending' (niveaux bas d'abord), ou 'random'.
 *  Retourne les matchs planifiés.
 */
export function planFirstPoolMatches(data: CompetitionData) {
  const participants = data.participants
  const groups = buildGroups(data)
  const assignments: [string, string][] = []

  // Récupérer l'ordre de planification depuis la configuration
  const order = data.competition.poolSchedulingOrder || 'ascending'

  // Collecter toutes les pools avec leurs participants et niveaux moyens
  const poolsToSchedule: { groupKey: string, pool: string[], avgLevel: number }[] = []

  groups.forEach((list, groupKey) => {
    const pools = data.pools[groupKey]
    if (!pools) return

    pools.forEach((pool) => {
      const avgLevel = poolAverageLevel(pool, participants)
      poolsToSchedule.push({ groupKey, pool, avgLevel })
    })
  })

  // Trier les pools selon l'ordre spécifié
  let sortedPools: typeof poolsToSchedule
  if (order === 'ascending') {
    // Croissant : on commence avec les pools avec les plus haut levels initiaux
    // = trier par niveau moyen décroissant
    sortedPools = poolsToSchedule.sort((a, b) => b.avgLevel - a.avgLevel)
  } else if (order === 'descending') {
    // Décroissant : on commence par les pools avec les plus bas levels
    sortedPools = poolsToSchedule.sort((a, b) => a.avgLevel - b.avgLevel)
  } else {
    // Aléatoire : mélanger (Fisher-Yates)
    const shuffled = [...poolsToSchedule]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    sortedPools = shuffled
  }

  // Planifier le premier match de chaque pool
  const scheduler = new Scheduler(playableDaysOf(data), (data.competition.maxMatchesPerDay ?? 4), data.competition.minRestDays, data.matchLimits || [])

  // D'abord enregistrer les matches déjà planifiés
  data.matches.filter((m) => m.scheduledDay).forEach((m) => scheduler.seed(m.scheduledDay!, m.participantAId, m.participantBId))

  // Puis planifier les premiers matches des pools dans l'ordre trié
  sortedPools.forEach(({ pool }) => {
    if (pool.length >= 2) {
      const a = pool[0]
      const b = pool[1]
      const day = scheduler.place(a, b)
      if (day) {
        // Utiliser un ID descriptif pour le match de pool
        const matchId = `pool-${pool[0]}-${pool[1]}`
        assignments.push([matchId, day])
      }
    }
  })

  return { assignments }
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
