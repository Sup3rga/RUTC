import { useState } from 'react'
import { Tab, Tabs } from '@heroui/react'
import type { CompetitionData } from '@/types'
import PageTitle from '@/components/common/PageTitle'
import PoolsOrganization from '@/components/pools/PoolsOrganization'
import PoolsVisualization from '@/components/pools/PoolsVisualization'

/** Pools : « Organisation » (pools, lancement, déplacements) et « Visualisation » (roadmap par catégorie). */
export default function PoolsPage({ competitionData }: { competitionData: CompetitionData }) {
  const [tab, setTab] = useState<'organisation' | 'visualisation'>('organisation')
  return (
    <>
      <div className="no-print"><PageTitle>Pools</PageTitle></div>
      <div className="no-print mb-4">
        <Tabs aria-label="Affichage des pools" selectedKey={tab} onSelectionChange={(key) => setTab(String(key) as typeof tab)}>
          <Tab key="organisation" title="Organisation" />
          <Tab key="visualisation" title="Visualisation" />
        </Tabs>
      </div>
      {tab === 'organisation' ? <PoolsOrganization competitionData={competitionData} /> : <PoolsVisualization competitionData={competitionData} />}
    </>
  )
}
