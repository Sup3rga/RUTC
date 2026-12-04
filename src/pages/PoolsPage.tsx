import type { CompetitionData } from '@/types'
import { buildGroups } from '@/lib/engine/groups'
import PrintHeader from '@/components/common/PrintHeader'
import PageTitle from '@/components/common/PageTitle'
import PoolActions from '@/components/pools/PoolActions'
import MovePlayers from '@/components/pools/MovePlayers'
import SwapPlayers from '@/components/pools/SwapPlayers'
import GroupCard from '@/components/pools/GroupCard'
import FinalsSummary from '@/components/pools/FinalsSummary'

export default function PoolsPage({ competitionData }: { competitionData: CompetitionData }) {
  const groups = buildGroups(competitionData)
  const isTournament = competitionData.competition.mode === 'tournoi'
  return (
    <>
      <PrintHeader />
      <PageTitle>Pools</PageTitle>
      <PoolActions competitionData={competitionData} />
      {isTournament && !competitionData.isStarted && Object.keys(competitionData.pools).length > 0 && (
        <>
          <SwapPlayers competitionData={competitionData} />
          {competitionData.competition.poolMode === 'permissive' && <MovePlayers competitionData={competitionData} />}
        </>
      )}
      {groups.size === 0 && <p className="text-default-500">Aucun groupe : ajoutez des participants admis, définissez les catégories et renseignez le label de chaque participant.</p>}
      {[...groups].map(([groupKey, members]) => <GroupCard key={groupKey} competitionData={competitionData} groupKey={groupKey} members={members} />)}
      <FinalsSummary competitionData={competitionData} />
    </>
  )
}
