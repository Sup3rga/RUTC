// Simulation au lancement : combien de matchs au maximum, et sur combien de jours ?
// On génère « sur le papier » toutes les étapes (pools, pool des gagnants, finales, ultime finale),
// puis on les place sur les jours disponibles avec les mêmes règles que la planification réelle.
import type { CompetitionData } from '@/types'
import { buildGroups } from './groups'
import { Scheduler, playableDaysOf } from './schedule'

export interface Simulation {
  totalMatches: number // nombre maximum de matchs
  daysUsed: number // jours de jeu nécessaires
  firstDay: string
  lastDay: string
  availableDays: number // jours disponibles dans la période (hors week-ends et périodes d'inactivité)
  perDay: number // matchs par jour testés
  fits: boolean // tout tient avec `perDay` matchs par jour
  requiredPerDay: number | null // minimum de matchs par jour pour tout placer (null = impossible, période trop courte)
  noDays: boolean // aucun jour disponible (dates absentes ou passées)
}

type Pair = [string, string]

const roundRobin = (ids: string[], homeAndAway: boolean): Pair[] => {
  if (ids.length < 2) return []
  if (ids.length === 2 && homeAndAway) return [[ids[0], ids[1]], [ids[1], ids[0]]]
  const pairs: Pair[] = []
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]])
  return pairs
}

function run(data: CompetitionData, pools: Record<string, string[][]>, days: string[], perDay: number) {
  const scheduler = new Scheduler(days, perDay, data.competition.minRestDays)
  const used = new Set<string>()
  let total = 0
  let unplaced = 0

  /** Place les matchs d'une étape ; renvoie le dernier jour (l'étape suivante commence après). */
  const placeStage = (pairs: Pair[]) => {
    let done = ''
    for (const [a, b] of pairs) {
      total++
      const day = scheduler.place(a, b)
      if (day) { used.add(day); if (day > done) done = day } else unplaced++
    }
    return done
  }

  const groups = [...buildGroups(data)]
  const isTournament = data.competition.mode === 'tournoi'
  const poolWinners = new Map<string, string[]>() // groupe -> vainqueurs de pools
  const qualified = new Map<string, string>() // groupe -> qualifié

  // Vague 1 : montée (échelle) ou pools
  for (const [key, list] of groups) {
    const ids = list.map((p) => p.id)
    if (!isTournament) {
      const n = ids.length
      if (n < 2) { qualified.set(key, ids[0]); continue }
      const chain = `M|${key}` // le « vainqueur courant » de l'échelle
      scheduler.setLast(chain, placeStage([[ids[n - 1], ids[n - 2]]]))
      for (let k = 1; k <= n - 2; k++) placeStage([[chain, ids[n - 2 - k]]])
      qualified.set(key, chain)
    } else {
      const winners = (pools[key] || []).map((pool, i) => {
        if (pool.length < 2) return pool[0]
        const id = `W|${key}|${i}`
        scheduler.setLast(id, placeStage(roundRobin(pool, true)))
        return id
      })
      poolWinners.set(key, winners)
    }
  }

  // Vague 2 : pool des gagnants
  if (isTournament) {
    for (const [key, winners] of poolWinners) {
      if (winners.length < 2) { qualified.set(key, winners[0]); continue }
      const id = `Q|${key}`
      scheduler.setLast(id, placeStage(roundRobin(winners, true)))
      qualified.set(key, id)
    }
  }

  // Vague 3 : finale de chaque catégorie dans une section
  const bySectionCategory = new Map<string, string[]>()
  for (const [key] of groups) {
    const sc = key.split('|').slice(0, 2).join('|')
    bySectionCategory.set(sc, [...(bySectionCategory.get(sc) || []), qualified.get(key)!])
  }
  const finals = new Map<string, string[]>() // catégorie -> vainqueurs de finales
  for (const [sc, ids] of bySectionCategory) {
    let id = ids[0]
    if (ids.length > 1) { id = `F|${sc}`; scheduler.setLast(id, placeStage(roundRobin(ids, false))) }
    const category = sc.split('|')[1]
    finals.set(category, [...(finals.get(category) || []), id])
  }

  // Vague 4 : ultime finale entre sections
  for (const [, ids] of finals) placeStage(roundRobin(ids, false))

  const sorted = [...used].sort()
  return { total, unplaced, daysUsed: used.size, firstDay: sorted[0] || '', lastDay: sorted[sorted.length - 1] || '' }
}

/** `pools` = pools qui seront utilisés (tournoi). `perDay` = matchs par jour souhaités. */
export function simulateCompetition(data: CompetitionData, pools: Record<string, string[][]>, perDay: number): Simulation {
  const days = playableDaysOf(data)
  const base = run(data, pools, days, perDay)
  let best = base
  let required: number | null = perDay

  if (base.unplaced > 0) {
    required = null
    if (days.length) {
      // On augmente le nombre de matchs par jour jusqu'à tout placer
      for (let p = perDay + 1; p <= Math.max(perDay, base.total); p++) {
        const attempt = run(data, pools, days, p)
        if (attempt.unplaced === 0) { required = p; best = attempt; break }
      }
    }
  }

  return {
    totalMatches: base.total,
    daysUsed: best.daysUsed, firstDay: best.firstDay, lastDay: best.lastDay,
    availableDays: days.length,
    perDay, fits: base.unplaced === 0, requiredPerDay: required, noDays: days.length === 0,
  }
}
