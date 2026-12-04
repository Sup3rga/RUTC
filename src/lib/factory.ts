import type { CompetitionData, CompetitionMode, PoolMode } from '@/types'

/** Génère un identifiant unique court. */
export const generateId = () => Math.random().toString(36).slice(2, 9)

export interface NewCompetitionForm {
  name: string
  startDate: string
  endDate: string
  mode: CompetitionMode
  poolSize: number
  poolMode: PoolMode
  labels: string
}

export const parseLabels = (text: string) =>
  text.split(',').map((x) => x.trim().replace(/\\|/g, '')).filter(Boolean)

export function newCompetition(f: NewCompetitionForm): CompetitionData {
  return {
    competition: {
      id: generateId(),
      name: f.name,
      startDate: f.startDate,
      endDate: f.endDate,
      inactivePeriods: [],
      mode: f.mode,
      poolSize: Math.max(3, Number(f.poolSize) || 3),
      poolMode: f.poolMode || 'strict',
      minRestDays: 0,
      sections: [{ id: 's1', name: 'Section 1', classes: [] }],
      categories: [],
      labels: parseLabels(f.labels),
      planDisplay: { showLabel: true, showPool: true, showCategory: true, showClass: false },
      bonusPoints: { pointsForVictory: 3, pointsForDefeat: 1, pointsForElimination: 5 }, // MCA 3 : valeurs par défaut
    },
    participants: [],
    matches: [],
    pools: {},
    winners: {},
    completedStages: {},
    isStarted: false,
  }
}

/** Remet la compétition à l'état « non lancée » (supprime pools et matchs). */
export function resetCompetition(data: CompetitionData) {
  data.pools = {}
  data.matches = []
  data.winners = {}
  data.completedStages = {}
  data.isStarted = false
}
