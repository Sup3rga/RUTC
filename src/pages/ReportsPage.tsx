import type { CompetitionData } from '@/types'
import PageTitle from '@/components/common/PageTitle'
import BonusConfig from '@/components/competitions/BonusConfig'
import ReportsTable from '@/components/reports/ReportsTable'

export default function ReportsPage({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  return (
    <>
      <PageTitle>Rapports de bonus</PageTitle>
      <BonusConfig competitionData={competitionData} />
      <ReportsTable competitionData={competitionData} query={query} />
    </>
  )
}
