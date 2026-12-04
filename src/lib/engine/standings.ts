// Classement d'un pool : J(oués), V(ictoires), N(uls), D(éfaites) et PTS = somme des scores des matchs joués.
import type { CompetitionData, Match } from '@/types'
import { isDraw, SCORE_EPSILON } from './scoring'

export interface StandingRow {
  participantId: string
  played: number
  wins: number
  draws: number
  losses: number
  points: number
}

/** 'A' | 'B' = vainqueur, 'D' = nul. Un forfait seul est toujours une défaite. */
function outcome(m: Match): 'A' | 'B' | 'D' {
  if (m.forfeitA !== m.forfeitB) return m.forfeitA ? 'B' : 'A'
  if (isDraw(m)) return 'D'
  return m.finalScoreA > m.finalScoreB ? 'A' : m.finalScoreB > m.finalScoreA ? 'B' : 'D'
}

/** Plus gros score donné par un participant dans un match : parmi ses 4 scores (3 de la partie 1 + 1 de la partie 2). */
const bestRawScore = (part1: (number | null)[], part2: number | null) =>
  Math.max(0, ...[...part1, part2].filter((x): x is number => x != null && isFinite(x)))

/**
 * Classement d'une étape (pool, pool des gagnants, finale…), du premier au dernier :
 *  1. score cumulé le plus haut ;
 *  2. si TOUS les participants ont le même cumul : le plus gros score unique obtenu pendant les matchs ;
 *  3. puis le level.
 */
export function rankStage(data: CompetitionData, stage: string, ids: string[]): string[] {
  const total: Record<string, number> = {}
  const best: Record<string, number> = {}
  ids.forEach((id) => { total[id] = 0; best[id] = 0 })

  for (const m of data.matches) {
    if (m.stage !== stage || !m.isDone) continue
    if (m.participantAId in total) { total[m.participantAId] += m.finalScoreA; best[m.participantAId] = Math.max(best[m.participantAId], bestRawScore(m.scoresPart1A, m.scorePart2A)) }
    if (m.participantBId in total) { total[m.participantBId] += m.finalScoreB; best[m.participantBId] = Math.max(best[m.participantBId], bestRawScore(m.scoresPart1B, m.scorePart2B)) }
  }

  const allEqual = ids.every((id) => Math.abs(total[id] - total[ids[0]]) < SCORE_EPSILON)
  const level = (id: string) => data.participants.find((p) => p.id === id)?.level || 0
  return [...ids].sort((x, y) => {
    if (Math.abs(total[y] - total[x]) >= SCORE_EPSILON) return total[y] - total[x]
    if (allEqual && Math.abs(best[y] - best[x]) >= SCORE_EPSILON) return best[y] - best[x]
    return level(y) - level(x)
  })
}

/** Lignes du tableau d'un pool, dans l'ordre du classement (ordre d'origine tant qu'aucun match n'est joué). */
export function poolStandings(data: CompetitionData, stage: string, memberIds: string[]): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    memberIds.map((id) => [id, { participantId: id, played: 0, wins: 0, draws: 0, losses: 0, points: 0 }]),
  )
  for (const m of data.matches) {
    if (m.stage !== stage || !m.isDone) continue
    const a = rows.get(m.participantAId)
    const b = rows.get(m.participantBId)
    if (!a || !b) continue
    const result = outcome(m)
    a.played++; b.played++
    a.points += m.finalScoreA; b.points += m.finalScoreB
    if (result === 'D') { a.draws++; b.draws++ }
    else if (result === 'A') { a.wins++; b.losses++ }
    else { b.wins++; a.losses++ }
  }
  const list = memberIds.map((id) => rows.get(id)!)
  if (!list.some((r) => r.played > 0)) return list
  return rankStage(data, stage, memberIds).map((id) => rows.get(id)!)
}
