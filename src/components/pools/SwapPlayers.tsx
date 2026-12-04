import { useState } from 'react'
import { Button } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { buildGroups } from '@/lib/engine/groups'
import SimpleSelect from '@/components/common/SimpleSelect'

/** Tournoi : échanger deux participants entre deux pools d'un même label. */
export default function SwapPlayers({ competitionData }: { competitionData: CompetitionData }) {
  const [participantAId, setParticipantAId] = useState('')
  const [participantBId, setParticipantBId] = useState('')
  const allParticipants = [...buildGroups(competitionData).values()].flat()
  const options = [{ value: '', label: '—' }, ...allParticipants.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.label})` }))]

  const swapParticipants = () =>
    updateActiveCompetition((data) => {
      for (const pools of Object.values(data.pools)) {
        const ia = pools.findIndex((pool) => pool.includes(participantAId))
        const ib = pools.findIndex((pool) => pool.includes(participantBId))
        if (ia >= 0 && ib >= 0 && ia !== ib) {
          const ja = pools[ia].indexOf(participantAId)
          const jb = pools[ib].indexOf(participantBId)
          pools[ia][ja] = participantBId
          pools[ib][jb] = participantAId
          return
        }
      }
      alert('Choisissez deux participants de pools différents du même label.')
    })

  return (
    <div className="no-print mb-4 flex flex-wrap items-end gap-3">
      <SimpleSelect className="w-72" label="Participant 1" value={participantAId} options={options} onChange={setParticipantAId} />
      <SimpleSelect className="w-72" label="Participant 2" value={participantBId} options={options} onChange={setParticipantBId} />
      <Button color="primary" onPress={swapParticipants}>Échanger</Button>
    </div>
  )
}
