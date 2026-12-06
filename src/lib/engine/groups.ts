// Catégories, groupes (section | catégorie | label) et répartition des labels.
import type { Category, CategoryRule, CompetitionData, Participant } from '@/types'

const normalize = (text: string) => (text || '').trim().toLowerCase()

/** Catégorie d'un participant (undefined si classe non admise ou aucun intervalle ne correspond). */
export function findParticipantCategory(data: CompetitionData, participant: Participant): Category | undefined {
  const section = data.competition.sections.find((s) => s.id === participant.sectionId)
  if (!section) return
  if (section.classes.length && !section.classes.map(normalize).includes(normalize(participant.className))) return
  return data.competition.categories.find((category) => {
    const rule = category.rules[participant.sectionId]
    return rule && rule.isActive && participant.level >= rule.minScore && participant.level <= rule.maxScore
  })
}

export const findParticipantRule = (data: CompetitionData, participant: Participant): CategoryRule | undefined =>
  findParticipantCategory(data, participant)?.rules[participant.sectionId]

function addToMap<T>(map: Map<string, T[]>, key: string, value: T) {
  if (!map.has(key)) map.set(key, [])
  map.get(key)!.push(value)
}

/** Groupes de jeu : clé "section|catégorie|label", membres triés par level décroissant. */
export function buildGroups(data: CompetitionData) {
  const groups = new Map<string, Participant[]>()
  for (const participant of data.participants) {
    const category = findParticipantCategory(data, participant)
    if (!category || !participant.label) continue
    addToMap(groups, `${participant.sectionId}|${category.id}|${participant.label}`, participant)
  }
  groups.forEach((list) => list.sort((a, b) => b.level - a.level))
  return groups
}

export interface SortedGroup {
  key: string
  sectionId: string
  categoryId: string
  label: string
  members: Participant[]
}

/**
 * Groupes triés pour l'affichage : section par section (ordre de la configuration), dans une section
 * catégorie par catégorie, et dans une catégorie label par label. Ne modifie pas l'ordre du moteur.
 */
export function sortedGroups(data: CompetitionData): SortedGroup[] {
  const position = (list: string[], value: string) => { const i = list.indexOf(value); return i < 0 ? list.length : i }
  const sectionIds = data.competition.sections.map((s) => s.id)
  const categoryIds = data.competition.categories.map((c) => c.id)
  const labels = data.competition.labels
  return [...buildGroups(data)]
    .map(([key, members]) => { const [sectionId, categoryId, ...rest] = key.split('|'); return { key, sectionId, categoryId, label: rest.join('|'), members } })
    .sort((a, b) =>
      position(sectionIds, a.sectionId) - position(sectionIds, b.sectionId)
      || position(categoryIds, a.categoryId) - position(categoryIds, b.categoryId)
      || position(labels, a.label) - position(labels, b.label)
      || a.label.localeCompare(b.label))
}
