import type { CompetitionData } from '@/types'
import PageTitle from '@/components/common/PageTitle'
import ParticipantForm from '@/components/participants/ParticipantForm'
import ImportExcel from '@/components/participants/ImportExcel'
import ParticipantsTable from '@/components/participants/ParticipantsTable'

export default function ParticipantsPage({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  return (
    <>
      <PageTitle>Participants ({competitionData.participants.length})</PageTitle>
      <div key={competitionData.competition.id} className={competitionData.isStarted ? "hidden" : "block"}>
        <ParticipantForm competitionData={competitionData} />
        <ImportExcel competitionData={competitionData} />
      </div>
      <ParticipantsTable competitionData={competitionData} query={query} />
    </>
  )
}
