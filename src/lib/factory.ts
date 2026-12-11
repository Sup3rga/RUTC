import type { CompetitionData, CompetitionMode, PoolMode, PoolSchedulingOrder } from '@/types'
import { DEFAULT_FRIENDLY_OPTIONS } from '@/lib/engine/friendly'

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
  preemptivePoolScheduling?: boolean
  poolSchedulingOrder?: PoolSchedulingOrder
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
      poolSchedulingOrder: f.poolSchedulingOrder || 'ascending',
      preemptivePoolScheduling: f.preemptivePoolScheduling ?? true,
      maxMatchesPerDay: 4, // MCA 5 : valeur par défaut
      poolHomeAndAway: false,
      finalsHomeAndAway: false,
      canonicalPoolCount: false,
    },
    participants: [],
    matches: [],
    pools: {},
    winners: {},
    completedStages: {},
    isStarted: false,
    trophyImage: '',
    matchLimits: [],
    friendlyMatches: [],
    friendlyOptions: { ...DEFAULT_FRIENDLY_OPTIONS },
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

/** Annule le lancement d'une compétition si aucun match n'est encore joué.
 *  Permet de modifier les paramètres verrouillés après le lancement.
 *  Ne supprime pas les données de la compétition (participants, etc.), mais reset l'état started.
 *  Retourne true si l'annulation a réussi, false sinon.
 */
export function cancelCompetitionLaunch(data: CompetitionData): boolean {
  // Vérifier si la compétition a été lancée
  if (!data.isStarted) return false

  // Vérifier qu'aucun match n'est encore joué
  const anyMatchDone = data.matches.some((m) =>
    m.isDone ||
    m.scoresPart1A.some((score) => score !== null) ||
    m.scoresPart1B.some((score) => score !== null) ||
    m.scorePart2A !== null || m.scorePart2B !== null
  )
  if (anyMatchDone) return false

  // Annuler le lancement : reset l'état started et clear les données de tournoi
  data.isStarted = false
  data.pools = {}
  data.matches = []
  data.winners = {}
  data.completedStages = {}
  return true
}
