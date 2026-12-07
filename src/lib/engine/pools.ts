// Mode tournoi : découpage d'un label en pools (modes strict / permissif) et édition manuelle.
import type { CompetitionData, PoolMode } from '@/types'
import { buildGroups } from './groups'
import { stageDescription } from './labels'

/**
 * Tailles des pools pour `n` membres et une taille voulue `k` (≥ 3).
 *
 * STRICT : des pools de k ; le reste forme un dernier pool. Si ce reste est de 1,
 *   on lui prend un membre au pool précédent (3,3,1 -> 3,2,2) : jamais de pool à 1 membre.
 * PERMISSIF : on évite les pools de 2, sauf si le label n'a que 2 membres.
 *   2 -> [2] · 3 -> [3] · 4 -> [4] · 5 -> [5] · 6 -> [3,3] · 7 -> [4,3] · 8 -> [4,4] · 9 -> [3,3,3] …
 */
export function poolSizes(n: number, k: number, mode: PoolMode): number[] {
  if (n <= 2) return n > 0 ? [n] : []
  k = Math.max(3, k)

  if (mode === 'strict') {
    const sizes: number[] = []
    for (let left = n; left > 0; left -= k) sizes.push(Math.min(k, left))
    const last = sizes.length - 1
    if (last > 0 && sizes[last] === 1) { sizes[last - 1]--; sizes[last]++ }
    return sizes
  }

  // permissif : on teste « floor(n/k) » et « ceil(n/k) » pools équilibrés, on garde le plus proche de k
  let best: number[] = [n]
  let bestScore = Infinity
  for (const count of new Set([Math.floor(n / k), Math.ceil(n / k)])) {
    if (count < 1) continue
    const base = Math.floor(n / count)
    const extra = n % count
    const sizes = Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
    if (Math.min(...sizes) < 3) continue
    const score = sizes.reduce((sum, x) => sum + Math.abs(x - k), 0)
    if (score < bestScore) { best = sizes; bestScore = score }
  }
  return best
}


/** Vérifie que le total de chaque catégorie est q × 2ⁿ (n ≥ 1). */
export function canonicalPoolCountIssues(data: CompetitionData): string[] {
  const q = Math.max(3, data.competition.poolSize || 3)
  const totals = new Map<string, number>()
  buildGroups(data).forEach((members, key) => {
    const categoryId = key.split('|')[1]
    totals.set(categoryId, (totals.get(categoryId) || 0) + members.length)
  })
  return [...totals].filter(([, total]) => {
    const ratio = total / q
    return ratio < 2 || !Number.isInteger(ratio) || !Number.isInteger(Math.log2(ratio))
  }).map(([categoryId, total]) => {
    const category = data.competition.categories.find((item) => item.id === categoryId)?.name || categoryId
    return `${category} : ${total} participant(s), attendu ${q} × 2ⁿ (n ≥ 1)`
  })
}

/** Pools de chaque groupe (sans modifier les données). */
export function computePools(data: CompetitionData): Record<string, string[][]> {
  const result: Record<string, string[][]> = {}
  buildGroups(data).forEach((list, groupKey) => {
    const ids = list.map((p) => p.id)
    let offset = 0
    result[groupKey] = poolSizes(ids.length, data.competition.poolSize, data.competition.poolMode || 'strict').map((size) => {
      const pool = ids.slice(offset, offset + size)
      offset += size
      return pool
    })
  })
  return result
}

export function generatePools(data: CompetitionData) {
  data.pools = computePools(data)
}

/** Les pools enregistrés contiennent-ils exactement les participants actuels de chaque groupe ? */
export function poolsAreConsistent(data: CompetitionData): boolean {
  for (const [groupKey, list] of buildGroups(data)) {
    const pools = data.pools[groupKey]
    if (!pools) return false
    const inPools = pools.flat().sort().join(',')
    const members = list.map((p) => p.id).sort().join(',')
    if (inPools !== members) return false
  }
  return true
}

/** Groupes ayant un pool à 1 membre (la compétition ne peut pas être lancée dans ce cas). */
export function singleMemberPools(data: CompetitionData, pools: Record<string, string[][]>): string[] {
  const problems: string[] = []
  for (const [groupKey, list] of Object.entries(pools)) {
    list.forEach((pool) => {
      if (pool.length < 2) problems.push(stageDescription(data, groupKey + '|L').replace(' · Qualifié', ''))
    })
  }
  return [...new Set(problems)]
}

/**
 * Déplace un participant dans un autre pool de son groupe, ou vers un nouveau pool (`'new'`).
 * Un pool devenu vide disparaît. Retourne false si rien n'a changé.
 */
export function movePlayer(data: CompetitionData, participantId: string, destination: number | 'new'): boolean {
  for (const [groupKey, pools] of Object.entries(data.pools)) {
    const from = pools.findIndex((pool) => pool.includes(participantId))
    if (from < 0) continue
    if (destination === from) return false
    if (destination === 'new' && pools[from].length === 1) return false // déjà seul dans son pool
    if (destination !== 'new' && !pools[destination]) return false
    pools[from] = pools[from].filter((id) => id !== participantId)
    if (destination === 'new') pools.push([participantId])
    else pools[destination].push(participantId)
    data.pools[groupKey] = pools.filter((pool) => pool.length > 0)
    return true
  }
  return false
}
