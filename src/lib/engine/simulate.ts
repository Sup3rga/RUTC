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
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    pairs.push([ids[i], ids[j]])
    if (homeAndAway) pairs.push([ids[j], ids[i]])
  }
  return pairs
}

/** Même ordre de confrontations que le moteur advance.ts. */
const buildPoolMatches = (ids: string[]): Pair[] => {
  if (ids.length < 2) return []
  if (ids.length === 2) return [[ids[0], ids[1]]]

  const players: (string | null)[] = [
    ids[0],
    ...ids.slice(2),
    ...(ids.length % 2 !== 0 ? [null] : []),
    ids[1],
  ]
  const rounds: Pair[][] = []
  const count = players.length

  for (let day = 0; day < count - 1; day++) {
    const matches: Pair[] = []
    for (let i = 0; i < count / 2; i++) {
      const a = players[i]
      const b = players[count - 1 - i]
      if (a !== null && b !== null) matches.push([a, b])
    }
    rounds.push(matches)

    const first = players[0]
    const rotating = players.slice(1)
    rotating.unshift(rotating.pop()!)
    players.splice(0, players.length, first, ...rotating)
  }

  const firstLeg = rounds.flat()
  return firstLeg
}

function poolAverageLevel(pool: string[], participants: CompetitionData['participants']): number {
  if (!pool.length) return 0
  return pool.reduce((sum, id) => sum + (participants.find((p) => p.id === id)?.level ?? 0), 0) / pool.length
}

function run(data: CompetitionData, pools: Record<string, string[][]>, days: string[], perDay: number) {
  const scheduler = new Scheduler(days, perDay, data.competition.minRestDays, data.matchLimits || [])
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
  const headToHead = (a: string, b: string): Pair[] => data.competition.poolHomeAndAway ? [[a, b], [b, a]] : [[a, b]]
  const isTournament = data.competition.mode === 'tournoi'
  const finalsHomeAndAway = data.competition.finalsHomeAndAway === true && (!isTournament || data.competition.canonicalPoolCount === true)
  const poolWinners = new Map<string, string[]>() // groupe -> vainqueurs de pools
  const qualified = new Map<string, string>() // groupe -> qualifié

  // Vague 1 : montée (échelle) ou pools
  if (!isTournament) {
    for (const [key, list] of groups) {
      const ids = list.map((p) => p.id)
      if (ids.length < 2) { qualified.set(key, ids[0]); continue }
      const chain = `M|${key}`
      scheduler.setLast(chain, placeStage(headToHead(ids[ids.length - 1], ids[ids.length - 2])))
      for (let k = 1; k <= ids.length - 2; k++) placeStage(headToHead(chain, ids[ids.length - 2 - k]))
      qualified.set(key, chain)
    }
  } else {
    const poolSchedules = [...groups].flatMap(([key]) =>
      (pools[key] || []).map((pool, index) => ({
        key,
        index,
        pool,
        winnerId: pool.length < 2 ? pool[0] : `W|${key}|${index}`,
        avgLevel: poolAverageLevel(pool, data.participants),
        matches: (() => {
          const firstLeg = buildPoolMatches(pool)
          const legacyTwoMemberReturn = data.competition.poolHomeAndAway == null && pool.length === 2
          return data.competition.poolHomeAndAway === true || legacyTwoMemberReturn
            ? [...firstLeg, ...firstLeg.map(([a, b]) => [b, a] as Pair)]
            : firstLeg
        })(),
        lastDay: '',
      }))
    )

    const order = data.competition.poolSchedulingOrder || 'ascending'
    if (order === 'ascending') poolSchedules.sort((a, b) => b.avgLevel - a.avgLevel)
    else if (order === 'descending') poolSchedules.sort((a, b) => a.avgLevel - b.avgLevel)
    else {
      for (let i = poolSchedules.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[poolSchedules[i], poolSchedules[j]] = [poolSchedules[j], poolSchedules[i]]
      }
    }

    // Même ordre d'insertion que advance.ts : un match de chaque pool, puis le suivant.
    const maxMatches = Math.max(0, ...poolSchedules.map((pool) => pool.matches.length))
    for (let matchIndex = 0; matchIndex < maxMatches; matchIndex++) {
      for (const pool of poolSchedules) {
        const match = pool.matches[matchIndex]
        if (!match) continue
        const day = scheduler.place(match[0], match[1])
        if (day) {
          total++
          used.add(day)
          if (day > pool.lastDay) pool.lastDay = day
        } else {
          total++
          unplaced++
        }
      }
    }

    for (const [key] of groups) {
      const winners = (pools[key] || []).map((pool, index) =>
        pool.length < 2 ? pool[0] : `W|${key}|${index}`
      )
      poolWinners.set(key, winners)
    }
    for (const pool of poolSchedules) {
      if (pool.winnerId && pool.lastDay) scheduler.setLast(pool.winnerId, pool.lastDay)
    }
  }

  // Vague 2 : pool des gagnants
  if (isTournament) {
    for (const [key, winners] of poolWinners) {
      if (winners.length < 2) { qualified.set(key, winners[0]); continue }
      const id = `Q|${key}`
      scheduler.setLast(id, placeStage(roundRobin(winners, finalsHomeAndAway)))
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
    if (ids.length > 1) { id = `F|${sc}`; scheduler.setLast(id, placeStage(roundRobin(ids, finalsHomeAndAway))) }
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
