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
import { calculateMatchScores, determineMatchWinner } from './scoring'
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
  }
  calculateMatchScores(match)
  return match
}

export function progressCompetition(data: CompetitionData) {
  if (!data.isStarted) return
  const groups = buildGroups(data)
  const isTournament = data.competition.mode === 'tournoi'
  let changed = true

  const matchesOfStage = (stage: string) => data.matches.filter((m) => m.stage === stage)
  const isStageComplete = (stage: string) => {
    const stageMatches = matchesOfStage(stage)
    return stageMatches.length > 0 && stageMatches.every((m) => m.isDone)
  }
  const addMatch = (stage: string, participantAId: string, participantBId: string) =>
    data.matches.push(createMatch(data, stage, participantAId, participantBId))

  /**
   * Tous contre tous (un seul participant = qualifié d'office).
   * Un pool de 2 membres (hors finales) joue un match aller ET un match retour.
   */
  const roundRobin = (stage: string, participantIds: string[], homeAndAway = false) => {
    if (participantIds.length < 2) { data.winners[stage] = participantIds[0]; return }
    if (participantIds.length === 2 && homeAndAway) {
      addMatch(stage, participantIds[0], participantIds[1])
      addMatch(stage, participantIds[1], participantIds[0])
      return
    }
    for (let i = 0; i < participantIds.length; i++) {
      for (let j = i + 1; j < participantIds.length; j++) addMatch(stage, participantIds[i], participantIds[j])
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

  while (changed) {
    changed = false
    const sectionFinals = new Map<string, string[]>() // "sec|cat" -> clés de groupes

    groups.forEach((list, groupKey) => {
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
          if (memberCount > 1 && stageMatches.length && stageMatches.every((m) => m.isDone)) {
            const winner = determineMatchWinner(data.participants, stageMatches[stageMatches.length - 1])
            if (stageMatches.length < memberCount - 1) {
              addMatch(stage, winner, participantIds[memberCount - 2 - stageMatches.length])
            } else {
              data.winners[qualifiedKey] = winner
            }
            changed = true
          }
        } else {
          // ----- Tournoi : pools, puis pool des gagnants s'il y en a plusieurs
          const pools = data.pools[groupKey] || []
          pools.forEach((poolMembers, poolIndex) => {
            const stage = `${groupKey}|p${poolIndex}`
            markStageDone(stage, () => roundRobin(stage, poolMembers, true))
            finalizeStage(stage)
          })
          if (pools.length && pools.every((_, i) => data.winners[`${groupKey}|p${i}`])) {
            const poolWinners = pools.map((_, i) => data.winners[`${groupKey}|p${i}`])
            if (pools.length === 1) {
              data.winners[qualifiedKey] = poolWinners[0]
              changed = true
            } else {
              const winnersPool = groupKey + '|w'
              markStageDone(winnersPool, () => roundRobin(winnersPool, poolWinners, true))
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
        markStageDone(finalStage, () => roundRobin(finalStage, groupKeys.map((k) => data.winners[k + '|L'])))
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
