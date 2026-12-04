import { useState } from 'react'
import { Button } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { movePlayer } from '@/lib/engine/pools'
import { participantFullName, poolLetter } from '@/lib/engine/labels'
import SimpleSelect from '@/components/common/SimpleSelect'

/** Mode permissif : déplacer un membre vers un autre pool du même groupe, ou vers un nouveau pool. */
export default function MovePlayers({ competitionData }: { competitionData: CompetitionData }) {
  const [participantId, setParticipantId] = useState('')
  const [destination, setDestination] = useState('')

  // Tous les membres placés dans un pool, avec leur pool actuel
  const placed = Object.values(competitionData.pools).flatMap((pools) =>
    pools.flatMap((pool, i) => pool.map((id) => ({ id, poolIndex: i, poolSize: pool.length }))))
  const current = placed.find((x) => x.id === participantId)
  const pools = Object.values(competitionData.pools).find((list) => list.some((pool) => pool.includes(participantId))) || []

  const participantOptions = [
    { value: '', label: '—' },
    ...placed.map((x) => {
      const p = competitionData.participants.find((y) => y.id === x.id)
      return { value: x.id, label: `${participantFullName(competitionData, x.id)} (${p?.label}) · Pool ${poolLetter(x.poolIndex)}` }
    }),
  ]
  const destinationOptions = [
    { value: '', label: '—' },
    ...pools.map((pool, i) => ({ value: String(i), label: `Pool ${poolLetter(i)} (${pool.length} membre${pool.length > 1 ? 's' : ''})`, disabled: i === current?.poolIndex }))
      .filter((o) => !o.disabled).map(({ value, label }) => ({ value, label })),
    ...(current && current.poolSize > 1 ? [{ value: 'new', label: 'Nouveau pool' }] : []),
  ]

  const move = () => {
    if (!participantId || !destination) return alert('Choisissez un participant et une destination.')
    updateActiveCompetition((data) => { movePlayer(data, participantId, destination === 'new' ? 'new' : Number(destination)) })
    setParticipantId(''); setDestination('')
  }

  return (
    <div className="no-print mb-4 flex flex-wrap items-end gap-3">
      <SimpleSelect className="w-80" label="Déplacer le participant" value={participantId} options={participantOptions} onChange={(v) => { setParticipantId(v); setDestination('') }} />
      <SimpleSelect className="w-64" label="Vers" value={destination} options={destinationOptions} isDisabled={!participantId} onChange={setDestination} />
      <Button color="primary" onPress={move}>Déplacer</Button>
    </div>
  )
}
