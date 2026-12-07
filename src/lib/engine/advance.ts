// Moteur de déroulement : crée les matchs suivants dès qu'une étape est terminée.
// Étapes (clé "stage") :
//   montée  : "sec|cat|label|m"  (échelle)
//   tournoi : "sec|cat|label|pN" (pool N) puis "sec|cat|label|w" (pool des gagnants)
//   finale de catégorie par section : "sec|cat|f"
//   ultime finale (entre sections)  : "cat|u"
// data.winners[étape] = id du vainqueur ; data.winners["sec|cat|label|L"] = qualifié du label.
import type { CompetitionData, Match } from '@/types'
import { generateId } from '../factory'
import { buildGroups } from './groups'
import { calculateMatchScores } from './scoring'
import { rankStage } from './standings'

export function createMatch(data: CompetitionData, stage: string, participantAId: string, participantBId: string): Match {
  const participantA = data.participants.find((p) => p.id === participantAId)
  const participantB = data.participants.find((p) => p.id === participantBId)
  const match: Match = {
    id: generateId(),
    stage,
    participantAId,
    participantBId,
    scoresPart1A: [null, null, null],
    scoresPart1B: [null, null, null],
    scorePart2A: null,
    scorePart2B: null,
    factorA: 1,
    factorB: 1, // facteur par défaut
    forfeitA: !!participantA?.forfeit,
    forfeitB: !!participantB?.forfeit,
    finalScoreA: 0,
    finalScoreB: 0,
    isDone: false,
    scheduledTime: '11:40',
  }
  calculateMatchScores(match)
  return match
}

export function progressCompetition(data: CompetitionData) {
  if (!data.isStarted) return
  const groups = buildGroups(data)
  const isTournament = data.competition.mode === 'tournoi'
  const poolOrder = data.competition.poolSchedulingOrder || 'ascending'
  const preemptive = data.competition.preemptivePoolScheduling !== false
  const finalsHomeAndAway = data.competition.finalsHomeAndAway === true && (!isTournament || data.competition.canonicalPoolCount === true)
  const levelOf = (id: string) => data.participants.find((p) => p.id === id)?.level ?? 0
  const average = (ids: string[]) => ids.length ? ids.reduce((sum, id) => sum + levelOf(id), 0) / ids.length : 0
  const orderedGroups = [...groups.entries()].sort((a, b) => {
    if (!isTournament || !preemptive || poolOrder === 'random') return 0
    const av = average((data.pools[a[0]] || []).flat())
    const bv = average((data.pools[b[0]] || []).flat())
    return poolOrder === 'ascending' ? bv - av : av - bv
  })
  if (isTournament && preemptive && poolOrder === 'random') {
    for (let i = orderedGroups.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[orderedGroups[i], orderedGroups[j]] = [orderedGroups[j], orderedGroups[i]]
    }
  }
  let changed = true

  const matchesOfStage = (stage: string) => data.matches.filter((m) => m.stage === stage)
  const isStageComplete = (stage: string) => {
    const stageMatches = matchesOfStage(stage)
    return stageMatches.length > 0 && stageMatches.every((m) => m.isDone)
  }
  const addMatch = (stage: string, participantAId: string, participantBId: string) =>
    data.matches.push(createMatch(data, stage, participantAId, participantBId))

  /**
   * Construit les journées d'un pool en tournoi toutes rondes.
   * Chaque participant rencontre chaque autre participant une fois.
   * Avec 2 participants, le match retour est également généré.
   */
  const buildPoolRounds = (ids: string[]): [string, string][][] => {
    if (ids.length < 2) return []

    if (ids.length === 2) {
      return data.competition.poolHomeAndAway === false
        ? [[[ids[0], ids[1]]]]
        : [[[ids[0], ids[1]]], [[ids[1], ids[0]]]]
    }

    const players: (string | null)[] = [
      ids[0],
      ...ids.slice(2),
      ...(ids.length % 2 !== 0 ? [null] : []),
      ids[1],
    ]

    const rounds: [string, string][][] = []
    const count = players.length

    for (let day = 0; day < count - 1; day++) {
      const dayMatches: [string, string][] = []

      for (let i = 0; i < count / 2; i++) {
        const a = players[i]
        const b = players[count - 1 - i]
        if (a !== null && b !== null) dayMatches.push([a, b])
      }

      rounds.push(dayMatches)

      // Rotation circulaire en conservant le premier participant.
      const first = players[0]
      const rotating = players.slice(1)
      rotating.unshift(rotating.pop()!)
      players.splice(0, players.length, first, ...rotating)
    }

    if (data.competition.poolHomeAndAway) {
      const returnRounds = rounds.map((round) => round.map(([a, b]) => [b, a] as [string, string]))
      return [...rounds, ...returnRounds]
    }
    return rounds
  }

  /**
   * Tous contre tous (un seul participant = qualifié d'office).
   * Un pool de 2 membres (hors finales) joue un match aller ET un match retour.
   */
  const roundRobin = (stage: string, participantIds: string[], homeAndAway = false) => {
    if (participantIds.length < 2) { data.winners[stage] = participantIds[0]; return }
    for (let i = 0; i < participantIds.length; i++) {
      for (let j = i + 1; j < participantIds.length; j++) {
        addMatch(stage, participantIds[i], participantIds[j])
        if (homeAndAway) addMatch(stage, participantIds[j], participantIds[i])
      }
    }
  }

  /**
   * Vainqueur d'une étape = score cumulé le plus haut.
   * Si tout le monde a le même cumul : le plus gros score unique obtenu pendant les matchs ; puis le level.
   */
  const topScorer = (stage: string) => {
    const ids = [...new Set(matchesOfStage(stage).flatMap((m) => [m.participantAId, m.participantBId]))]
    return rankStage(data, stage, ids)[0]
  }

  const markStageDone = (stage: string, action: () => void) => {
    if (!data.completedStages[stage]) { data.completedStages[stage] = 1; action(); changed = true }
  }

  const finalizeStage = (stage: string) => {
    if (!data.winners[stage] && isStageComplete(stage)) { data.winners[stage] = topScorer(stage); changed = true }
  }

  // En mode préemptif, générer immédiatement tous les matchs des pools.
  // L'insertion se fait par journées : premier match de chaque pool, puis deuxième, etc.
  if (isTournament && preemptive) {
    const poolSchedules = [...groups.entries()].flatMap(([groupKey]) =>
      (data.pools[groupKey] || []).map((members, index) => ({
        stage: `${groupKey}|p${index}`,
        members,
        level: average(members),
        rounds: buildPoolRounds(members),
      }))
    )

    // Ordre global des pools selon leur niveau moyen.
    if (poolOrder === 'ascending') {
      poolSchedules.sort((a, b) => b.level - a.level)
    } else if (poolOrder === 'descending') {
      poolSchedules.sort((a, b) => a.level - b.level)
    } else {
      for (let i = poolSchedules.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[poolSchedules[i], poolSchedules[j]] = [poolSchedules[j], poolSchedules[i]]
      }
    }

    // Aplatir les journées de chaque pool tout en conservant leur ordre.
    const scheduledPools = poolSchedules.map((pool) => ({
      ...pool,
      matches: pool.rounds.flat(),
      existingPairs: new Set(
        matchesOfStage(pool.stage).map((match) =>
          data.competition.poolHomeAndAway || pool.members.length === 2
            ? `${match.participantAId}->${match.participantBId}`
            : [match.participantAId, match.participantBId].sort().join('<->')
        )
      ),
    }))

    const maxMatches = Math.max(0, ...scheduledPools.map((pool) => pool.matches.length))

    // Jour 1 : premier match de chaque pool ; jour 2 : deuxième match de chaque pool, etc.
    for (let matchIndex = 0; matchIndex < maxMatches; matchIndex++) {
      scheduledPools.forEach(({ stage, members, matches, existingPairs }) => {
        data.completedStages[stage] = 1
        const match = matches[matchIndex]
        if (!match) return

        const [participantAId, participantBId] = match
        const pairKey = data.competition.poolHomeAndAway || members.length === 2
          ? `${participantAId}->${participantBId}`
          : [participantAId, participantBId].sort().join('<->')
        if (!existingPairs.has(pairKey)) {
          addMatch(stage, participantAId, participantBId)
          existingPairs.add(pairKey)
        }
      })
    }

    // Marquer aussi les pools sans match (un seul participant ou aucun match à générer).
    scheduledPools.forEach(({ stage }) => {
      data.completedStages[stage] = 1
    })
  }

  while (changed) {
    changed = false
    const sectionFinals = new Map<string, string[]>() // "sec|cat" -> clés de groupes

    orderedGroups.forEach(([groupKey, list]) => {
      const qualifiedKey = groupKey + '|L'
      const participantIds = list.map((p) => p.id)
      const memberCount = idsLength(participantIds)

      if (!data.winners[qualifiedKey]) {
        if (!isTournament) {
          // ----- La montée : le dernier affronte l'avant-dernier, le vainqueur monte d'un cran...
          const stage = groupKey + '|m'
          markStageDone(stage, () => {
            if (memberCount < 2) data.winners[qualifiedKey] = participantIds[0]
            else addMatch(stage, participantIds[memberCount - 1], participantIds[memberCount - 2])
          })
          const stageMatches = matchesOfStage(stage)
          const legs = data.competition.poolHomeAndAway ? 2 : 1
          if (memberCount > 1 && stageMatches.length && stageMatches.every((m) => m.isDone)) {
            const encounters = Math.floor(stageMatches.length / legs)
            if (legs === 2 && stageMatches.length % 2 === 1) {
              const firstLeg = stageMatches[stageMatches.length - 1]
              addMatch(stage, firstLeg.participantBId, firstLeg.participantAId)
            } else {
              const winner = rankStage(data, stage, [...new Set(stageMatches.flatMap((m) => [m.participantAId, m.participantBId]))])[0]
              if (encounters < memberCount - 1) addMatch(stage, winner, participantIds[memberCount - 2 - encounters])
              else data.winners[qualifiedKey] = winner
              changed = true
            }
          }
        } else {
          // ----- Tournoi : pools, puis pool des gagnants s'il y en a plusieurs
          const pools = data.pools[groupKey] || []
          const orderedPools = pools.map((members, index) => ({ members, index, level: average(members) }))
          if (preemptive) {
            if (poolOrder === 'ascending') orderedPools.sort((a, b) => b.level - a.level)
            else if (poolOrder === 'descending') orderedPools.sort((a, b) => a.level - b.level)
            else {
              for (let i = orderedPools.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1))
                ;[orderedPools[i], orderedPools[j]] = [orderedPools[j], orderedPools[i]]
              }
            }
          }
          orderedPools.forEach(({ members: poolMembers, index: poolIndex }) => {
            const stage = `${groupKey}|p${poolIndex}`

            if (!preemptive) {
              const legacyTwoMemberReturn = data.competition.poolHomeAndAway == null && poolMembers.length === 2
              markStageDone(stage, () => roundRobin(stage, poolMembers, data.competition.poolHomeAndAway === true || legacyTwoMemberReturn))
            } else if (poolMembers.length === 1 && !data.winners[stage]) {
              // Un pool d'un seul participant est gagné automatiquement.
              data.winners[stage] = poolMembers[0]
              changed = true
            }

            finalizeStage(stage)
          })
          if (pools.length && pools.every((_, i) => data.winners[`${groupKey}|p${i}`])) {
            const poolWinners = pools.map((_, i) => data.winners[`${groupKey}|p${i}`])
            if (pools.length === 1) {
              data.winners[qualifiedKey] = poolWinners[0]
              changed = true
            } else {
              const winnersPool = groupKey + '|w'
              markStageDone(winnersPool, () => roundRobin(winnersPool, poolWinners, finalsHomeAndAway))
              finalizeStage(winnersPool)
              if (data.winners[winnersPool]) {
                data.winners[qualifiedKey] = data.winners[winnersPool]
                changed = true
              }
            }
          }
        }
      }

      const sectionCategory = groupKey.split('|').slice(0, 2).join('|')
      if (!sectionFinals.has(sectionCategory)) sectionFinals.set(sectionCategory, [])
      sectionFinals.get(sectionCategory)!.push(groupKey)
    })

    // ----- Finale d'une catégorie dans une section
    const finalsByCategory = new Map<string, string[]>()
    sectionFinals.forEach((groupKeys, sectionCategory) => {
      const finalStage = sectionCategory + '|f'
      if (groupKeys.every((k) => data.winners[k + '|L'])) {
        markStageDone(finalStage, () => roundRobin(finalStage, groupKeys.map((k) => data.winners[k + '|L']), finalsHomeAndAway))
        finalizeStage(finalStage)
      }
      const categoryId = sectionCategory.split('|')[1]
      if (!finalsByCategory.has(categoryId)) finalsByCategory.set(categoryId, [])
      finalsByCategory.get(categoryId)!.push(finalStage)
    })

    // ----- Ultime finale : même catégorie, sections différentes
    finalsByCategory.forEach((finalStages, categoryId) => {
      if (finalStages.every((fs) => data.winners[fs])) {
        const ultimateFinal = categoryId + '|u'
        markStageDone(ultimateFinal, () => roundRobin(ultimateFinal, finalStages.map((f) => data.winners[f])))
        finalizeStage(ultimateFinal)
      }
    })
  }

  function idsLength(ids: string[]) { return ids.length }
}
