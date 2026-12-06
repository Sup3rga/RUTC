import type { CompetitionData } from '@/types'
import { sortedGroups } from '@/lib/engine/groups'
import PoolActions from '@/components/pools/PoolActions'
import MovePlayers from '@/components/pools/MovePlayers'
import SwapPlayers from '@/components/pools/SwapPlayers'
import GroupCard from '@/components/pools/GroupCard'
import FinalsSummary from '@/components/pools/FinalsSummary'

/**
 * Onglet « Organisation » : l'ordre d'affichage est section par section ; dans une section,
 * catégorie par catégorie ; dans une catégorie, tous les labels avant de passer à la suivante.
 */
export default function PoolsOrganization({ competitionData }: { competitionData: CompetitionData }) {
  const groups = sortedGroups(competitionData)
  const isTournament = competitionData.competition.mode === 'tournoi'
  const { sections, categories } = competitionData.competition
  const sectionIds = [...new Set(groups.map((g) => g.sectionId))]

  return (
    <>
      <PoolActions competitionData={competitionData} />
      {isTournament && !competitionData.isStarted && Object.keys(competitionData.pools).length > 0 && (
        <>
          <SwapPlayers competitionData={competitionData} />
          {competitionData.competition.poolMode === 'permissive' && <MovePlayers competitionData={competitionData} />}
        </>
      )}
      {groups.length === 0 && <p className="text-default-500">Aucun groupe : ajoutez des participants admis, définissez les catégories et renseignez le label de chaque participant.</p>}
      {sectionIds.map((sectionId) => {
        const inSection = groups.filter((g) => g.sectionId === sectionId)
        const categoryIds = [...new Set(inSection.map((g) => g.categoryId))]
        return (
          <div key={sectionId} className="mb-6">
            <h2 className="mb-3 mt-4 border-b-2 border-gold pb-1 text-2xl font-bold">{sections.find((s) => s.id === sectionId)?.name || sectionId}</h2>
            {categoryIds.map((categoryId) => (
              <div key={categoryId} className="mb-4">
                <h3 className="mb-2 text-lg font-semibold text-default-600">{categories.find((c) => c.id === categoryId)?.name || categoryId}</h3>
                {inSection.filter((g) => g.categoryId === categoryId).map((g) => (
                  <GroupCard key={g.key} competitionData={competitionData} groupKey={g.key} members={g.members} />
                ))}
              </div>
            ))}
          </div>
        )
      })}
      <FinalsSummary competitionData={competitionData} />
    </>
  )
}
