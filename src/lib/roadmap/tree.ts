// Arbre du roadmap d'une catégorie : pools -> pool des gagnants -> finale de section -> ultime finale.
// Les étapes pas encore jouées sont représentées par des « placeholders » (ex. « 1er du Pool Z »).
// Mêmes clés d'étapes que le moteur (advance.ts) : data.winners[node.stage] = vainqueur de l'étape.
import type { CompetitionData } from '@/types'
import { computePools, poolsAreConsistent } from '@/lib/engine/pools'
import { sortedGroups, type SortedGroup } from '@/lib/engine/groups'
import { participantFullName, stepLabel } from '@/lib/engine/labels'
import { poolStandings, type StandingRow } from '@/lib/engine/standings'

export type NodeKind = 'pool' | 'ladder' | 'winners' | 'final' | 'ultimate'

export interface RoadmapRow {
  name: string
  sub?: string // classe ou level, affiché en petit
  placeholder: boolean // vrai = « 1er du Pool Z », « Qualifié · Label A »…
  qualified: boolean // a gagné l'étape
  stats?: StandingRow
}

export interface RoadmapNode {
  stage: string
  kind: NodeKind
  caption: string // petit texte au-dessus de la boîte (section, catégorie)
  title: string // en-tête de la boîte
  placeholder: string // texte du participant attendu, vu depuis l'étape suivante
  rows: RoadmapRow[]
  showStats: boolean // colonnes J V N D PTS
  started: boolean // au moins un match joué dans l'étape
  children: RoadmapNode[]
}

export interface CategoryRoadmap {
  categoryId: string
  categoryName: string
  root: RoadmapNode
  winnerName: string // vainqueur de l'étape racine ('' tant qu'inconnu)
}

export interface RoadmapResult {
  roadmaps: CategoryRoadmap[]
  previewPools: boolean // vrai si les pools affichés ne sont pas encore générés (aperçu)
}

const hasMatches = (data: CompetitionData, stage: string) => data.matches.some((m) => m.stage === stage)

function participantRow(data: CompetitionData, id: string, stats?: StandingRow, qualified = false): RoadmapRow {
  const p = data.participants.find((x) => x.id === id)
  return { name: participantFullName(data, id), sub: p?.className ? `(${p.className})` : undefined, placeholder: false, qualified, stats }
}

/** Lignes d'une étape tirée des gagnants des étapes précédentes : le vainqueur s'il est connu, sinon le placeholder. */
function rowsFromChildren(data: CompetitionData, stage: string, children: RoadmapNode[]): Pick<RoadmapNode, 'rows' | 'showStats' | 'started'> {
  if (hasMatches(data, stage)) {
    // Étape générée : classement réel de ses participants
    const ids = [...new Set(data.matches.filter((m) => m.stage === stage).flatMap((m) => [m.participantAId, m.participantBId]))]
    const standings = poolStandings(data, stage, ids)
    const winner = data.winners[stage]
    return { rows: standings.map((r) => participantRow(data, r.participantId, r, winner === r.participantId)), showStats: true, started: standings.some((r) => r.played > 0) }
  }
  return {
    rows: children.map((child) => {
      const id = data.winners[child.stage]
      return id ? participantRow(data, id) : { name: child.placeholder, placeholder: true, qualified: false }
    }),
    showStats: false,
    started: false,
  }
}

export function buildRoadmaps(data: CompetitionData): RoadmapResult {
  const isTournament = data.competition.mode === 'tournoi'
  const sectionName = (id: string) => data.competition.sections.find((s) => s.id === id)?.name || id
  const useStored = data.isStarted || poolsAreConsistent(data)
  const pools = useStored ? data.pools : computePools(data)
  const groups = sortedGroups(data)

  /** Une étape de label : pools (+ pool des gagnants) en tournoi, échelle en « montée ». */
  const groupNode = (group: SortedGroup): RoadmapNode => {
    const caption = sectionName(group.sectionId)
    const labelPrefix = `Label ${group.label} · `
    if (!isTournament) {
      const stage = group.key + '|L'
      return {
        stage, kind: 'ladder', caption, title: `${labelPrefix}Montée`, placeholder: '',
        rows: [...group.members].reverse().map((p) => ({ name: `${p.firstName} ${p.lastName}`, sub: `(${p.level})`, placeholder: false, qualified: data.winners[stage] === p.id })),
        showStats: false, started: data.matches.some((m) => m.stage === group.key + '|m' && m.isDone), children: [],
      }
    }
    const groupPools = pools[group.key] || []
    const leaves: RoadmapNode[] = groupPools.map((ids, i) => {
      const stage = `${group.key}|p${i}`
      const standings = poolStandings(data, stage, ids)
      const winner = data.winners[stage]
      return {
        stage, kind: 'pool', caption, title: labelPrefix + stepLabel(stage), placeholder: `1er du ${stepLabel(stage)}`,
        rows: standings.map((r) => participantRow(data, r.participantId, r, winner === r.participantId)),
        showStats: true, started: standings.some((r) => r.played > 0), children: [],
      }
    })
    if (leaves.length <= 1) return leaves[0]
    const stage = group.key + '|w'
    return { stage, kind: 'winners', caption, title: `${labelPrefix}Pool des gagnants`, placeholder: '', ...rowsFromChildren(data, stage, leaves), children: leaves }
  }

  /** Fin d'une section pour une catégorie : finale entre les labels (s'il y en a plusieurs). */
  const sectionNode = (sectionId: string, categoryId: string, sectionGroups: SortedGroup[]): RoadmapNode => {
    const children = sectionGroups.map(groupNode).filter(Boolean)
    children.forEach((child, i) => { child.placeholder = `Qualifié · Label ${sectionGroups[i].label}` })
    if (children.length === 1) return children[0]
    const stage = `${sectionId}|${categoryId}|f`
    return { stage, kind: 'final', caption: sectionName(sectionId), title: 'Finale', placeholder: '', ...rowsFromChildren(data, stage, children), children }
  }

  const roadmaps: CategoryRoadmap[] = []
  for (const category of data.competition.categories) {
    const inCategory = groups.filter((g) => g.categoryId === category.id)
    if (!inCategory.length) continue
    const sectionIds = [...new Set(inCategory.map((g) => g.sectionId))]
    const sectionNodes = sectionIds.map((sid) => sectionNode(sid, category.id, inCategory.filter((g) => g.sectionId === sid)))
    sectionNodes.forEach((node, i) => { node.placeholder = `Vainqueur · ${sectionName(sectionIds[i])}` })

    let root: RoadmapNode
    if (sectionNodes.length === 1) root = sectionNodes[0]
    else {
      const stage = `${category.id}|u`
      root = { stage, kind: 'ultimate', caption: category.name, title: 'Ultime finale', placeholder: '', ...rowsFromChildren(data, stage, sectionNodes), children: sectionNodes }
    }
    const winnerId = data.winners[root.stage]
    roadmaps.push({ categoryId: category.id, categoryName: category.name, root, winnerName: winnerId ? participantFullName(data, winnerId) : '' })
  }

  const previewPools = isTournament && !useStored && roadmaps.length > 0
  return { roadmaps, previewPools }
}
