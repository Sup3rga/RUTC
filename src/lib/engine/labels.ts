// Libellés lisibles des étapes et informations d'un match (planning, tableaux).
import type { CompetitionData, Match } from '@/types'
import { findParticipantCategory } from './groups'

/** Nom d'un pool : Z, Y, X… (0 -> Z). Au-delà de 26 : Z1, Y1… */
export const poolLetter = (index: number) => String.fromCharCode(90 - (index % 26)) + (index >= 26 ? Math.floor(index / 26) : '')

export function stepLabel(stage: string): string {
  const suffix = stage.split('|').pop()!
  if (suffix === 'm') return 'Montée'
  if (suffix === 'w') return 'Pool des gagnants'
  if (suffix === 'f') return 'Finale'
  if (suffix === 'u') return 'Ultime finale'
  if (suffix === 'L') return 'Qualifié'
  return suffix.startsWith('p') ? 'Pool ' + poolLetter(Number(suffix.slice(1))) : suffix
}

/** Ex. : "Section 1 · Catégorie 2 · Label A · Pool 1" */
export function stageDescription(data: CompetitionData, stage: string): string {
  if (stage === 'friendly') return 'Match amical'
  const parts = stage.split('|')
  const suffix = parts[parts.length - 1]
  const categoryName = (id: string) => data.competition.categories.find((c) => c.id === id)?.name
  if (suffix === 'u') return `${categoryName(parts[0])} · ${stepLabel(stage)}`
  return [
    data.competition.sections.find((s) => s.id === parts[0])?.name,
    categoryName(parts[1]),
    parts.length > 3 || suffix === 'L' ? `Label ${parts[2]}` : '',
    stepLabel(stage),
  ].filter(Boolean).join(' · ')
}

/** « (aller) » / « (retour) » pour un pool de 2 membres, sinon vide. */
export function legLabel(data: CompetitionData, match: Match): string {
  const suffix = match.stage.split('|').pop()!
  if (!(suffix.startsWith('p') || suffix === 'w')) return ''
  const sameStage = data.matches.filter((m) => m.stage === match.stage)
  if (sameStage.length !== 2) return ''
  return sameStage[0].id === match.id ? ' (aller)' : ' (retour)'
}

export const participantFullName = (data: CompetitionData, id: string) => {
  const participant = data.participants.find((x) => x.id === id)
  return participant ? `${participant.firstName} ${participant.lastName}` : '—'
}

/** Informations d'un match pour le planning. */
export function matchDetails(data: CompetitionData, match: Match) {
  const participantA = data.participants.find((p) => p.id === match.participantAId)
  const participantB = data.participants.find((p) => p.id === match.participantBId)
  const classes = [...new Set([participantA?.className, participantB?.className].filter(Boolean))].join(' / ')
  return {
    names: `${participantFullName(data, match.participantAId)} vs ${participantFullName(data, match.participantBId)}`,
    category: participantA ? findParticipantCategory(data, participantA)?.name || '' : '',
    label: [...new Set([participantA?.label, participantB?.label].filter(Boolean))].join(' / '),
    pool: stepLabel(match.stage) + legLabel(data, match),
    class: classes,
  }
}
