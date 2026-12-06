import type { CompetitionData } from '@/types'
import PageTitle from '@/components/common/PageTitle'
import CreateCompetitionForm from '@/components/competitions/CreateCompetitionForm'
import CompetitionPicker from '@/components/competitions/CompetitionPicker'
import CompetitionSettings from '@/components/competitions/CompetitionSettings'
import OffPeriods from '@/components/competitions/OffPeriods'
import SectionsEditor from '@/components/competitions/SectionsEditor'
import CategoriesEditor from '@/components/competitions/CategoriesEditor'
import BonusConfig from '@/components/competitions/BonusConfig'
import TrophyImage from '@/components/competitions/TrophyImage'
import DatabaseTransfer from '@/components/competitions/DatabaseTransfer'
import SoundConfig from '@/components/competitions/SoundConfig'
import BackgroundImage from '@/components/competitions/BackgroundImage'

export default function CompetitionsPage({ activeData }: { activeData?: CompetitionData }) {
  return (
    <>
      <PageTitle>Compétitions</PageTitle>
      <CreateCompetitionForm />
      <CompetitionPicker />
      <DatabaseTransfer />
      {activeData && (
        <div key={activeData.competition.id}>
          <CompetitionSettings competitionData={activeData} />
          <TrophyImage competitionData={activeData} />
          <OffPeriods competitionData={activeData} />
          <SectionsEditor competitionData={activeData} />
          <CategoriesEditor competitionData={activeData} />
          <BonusConfig competitionData={activeData} />
        </div>
      )}
      <SoundConfig />
      <BackgroundImage />
    </>
  )
}
