import { Card, CardBody } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { participantFullName, stageDescription } from '@/lib/engine/labels'

/** Vainqueurs des finales de catégorie et des ultimes finales. */
export default function FinalsSummary({ competitionData }: { competitionData: CompetitionData }) {
  const rows = Object.entries(competitionData.winners).filter(([key]) => /\|(f|u)$/.test(key))
  if (!rows.length) return null
  return (
    <>
      <h3 className="mb-2 mt-6 text-lg font-semibold">Finales</h3>
      {rows.map(([key, winnerId]) => (
        <Card key={key} shadow="sm" className="mb-2"><CardBody className="p-4">
          <b>{stageDescription(competitionData, key)}</b> : <span className="font-semibold text-success-600">{participantFullName(competitionData, winnerId)}</span>
        </CardBody></Card>
      ))}
    </>
  )
}
