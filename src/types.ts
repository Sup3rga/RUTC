// Tous les types de données de l'application.
// Nommage explicite pour faciliter la lecture et la maintenance (MCA 1 & 2).

export type CompetitionMode = 'montante' | 'tournoi'

/** strict : pools de taille fixe ; permissive : évite les pools de 2 (sauf label de 2 membres). */
export type PoolMode = 'strict' | 'permissive'

export interface Section {
  id: string
  name: string
  /** Classes admises dans cette section (vide = toutes les classes) */
  classes: string[]
}

/** Réglage d'une catégorie pour UNE section. */
export interface CategoryRule {
  isActive: boolean // la catégorie existe-t-elle dans cette section ?
  minScore: number // score minimum admis
  maxScore: number // score maximum admis
  part1DurationSeconds: number // durée de la partie 1 (secondes)
  part2DurationSeconds: number // durée de la partie 2 (secondes)
  /** Durée imposée de chaque séance Monkeytype en partie 1 (secondes ; 0 ou absent = pas de contrôle). */
  part1SessionSeconds?: number
}

export interface Category {
  id: string
  name: string
  /** clé = id de section */
  rules: Record<string, CategoryRule>
}

export interface OffPeriod {
  startDate: string // AAAA-MM-JJ
  endDate: string
}

/** Plafond de matchs sur un intervalle de dates : au plus `maxMatches` matchs entre `startDate` et `endDate` (inclus). */
export type MatchLimitScope = 'interval' | 'daily' | 'weekdays'

export interface MatchLimit {
  startDate: string // AAAA-MM-JJ
  endDate: string
  maxMatches: number
  scope?: MatchLimitScope // absent = ancien comportement : total sur l'intervalle
  weekdays?: number[] // 0 dimanche ... 6 samedi, utilisé avec scope='weekdays'
}

/** Informations supplémentaires affichées dans le planning (le nom du participant est toujours affiché). */
export interface PlanDisplay {
  showLabel: boolean
  showPool: boolean
  showCategory: boolean
  showClass: boolean
}

/** Configuration des bonus de rapport (MCA 3). Ces points n'interviennent pas dans les scores de match. */
export interface BonusPointsConfig {
  pointsForVictory: number // défaut 3
  pointsForDefeat: number // défaut 1
  pointsForElimination: number // défaut 5
}

/** Ordre de planification des pools de départ. */
export type PoolSchedulingOrder = 'ascending' | 'descending' | 'random'

export interface Competition {
  id: string
  name: string
  startDate: string
  endDate: string
  inactivePeriods: OffPeriod[]
  mode: CompetitionMode
  poolSize: number
  poolMode: PoolMode
  minRestDays: number // jours de repos minimum entre deux matchs d'un même participant (0 = aucun)
  sections: Section[]
  categories: Category[]
  labels: string[]
  planDisplay: PlanDisplay
  bonusPoints: BonusPointsConfig // MCA 3 : configuration des bonus
  poolSchedulingOrder: PoolSchedulingOrder // ordre de priorité des pools
  preemptivePoolScheduling: boolean // planifier le premier match de chaque pool avant les suivants
  maxMatchesPerDay: number // MCA 5 : maximum de matchs par jour
  poolHomeAndAway?: boolean // matchs aller-retour dans la première phase
  finalsHomeAndAway?: boolean // matchs aller-retour dans les phases finales (sauf ultime finale)
  canonicalPoolCount?: boolean // impose q × 2^n participants par groupe/catégorie
}

export interface Participant {
  id: string
  code: string
  lastName: string // nom
  firstName: string // prénom
  sectionId: string
  className: string // classe
  label: string
  level: number
  forfeit?: boolean // forfait pour tous les matchs à venir
  bonusPoints: number // MCA 3 : points de bonus accumulés (rapports)
}

export interface Match {
  id: string
  stage: string
  participantAId: string // id participant A
  participantBId: string // id participant B
  scoresPart1A: (number | null)[] // 3 scores partie 1
  scoresPart1B: (number | null)[]
  scorePart2A: number | null // score partie 2
  scorePart2B: number | null
  factorA: number // facteur du participant A pour CE match (1 par défaut)
  factorB: number
  forfeitA: boolean // A déclaré forfait
  forfeitB: boolean
  finalScoreA: number // score final calculé
  finalScoreB: number
  isDone: boolean
  scheduledDay?: string // jour planifié AAAA-MM-JJ
  scheduledTime?: string // heure prévue HH:MM (11:40 par défaut)
  validatedAt?: string // jour de validation
  /** Bonus attribués à chaque participant lors de la validation du match. */
  bonusPointsA?: number
  bonusPointsB?: number
  /** Match amical : hors compétition (aucun bonus, aucune étape suivante). Les noms sont saisis librement. */
  friendly?: boolean
  nameA?: string // nom complet du joueur A (match amical seulement)
  nameB?: string
}

/** Réglages des matchs amicaux d'une compétition. */
export interface FriendlyOptions {
  /** Les postes Station peuvent-ils proposer / accepter des matchs amicaux ? (Le Manager peut toujours en programmer.) */
  enabled: boolean
  part1DurationSeconds: number
  part2DurationSeconds: number
  /** Durée imposée de chaque séance Monkeytype en partie 1 (0 = pas de contrôle). */
  part1SessionSeconds: number
}

export interface CompetitionData {
  competition: Competition
  participants: Participant[]
  matches: Match[]
  /** tournoi : pools par groupe (clé = "section|categorie|label") */
  pools: Record<string, string[][]>
  /** vainqueurs par étape */
  winners: Record<string, string>
  /** étapes déjà générées */
  completedStages: Record<string, number>
  isStarted: boolean
  /** Image PNG (data URL) du trophée, affichée dans le roadmap des pools. */
  trophyImage?: string
  /** Plafonds de matchs par intervalle de dates (planning). */
  matchLimits?: MatchLimit[]
  /** Matchs amicaux (séparés des matchs de la compétition : le moteur ne les voit jamais). */
  friendlyMatches?: Match[]
  friendlyOptions?: FriendlyOptions
}

export interface AppState {
  currentCompetitionId: string
  competitions: Record<string, CompetitionData>
}
