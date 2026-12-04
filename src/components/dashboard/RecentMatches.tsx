import { Button, Card, CardBody, CardHeader, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import type { CompetitionData, Match } from '@/types'
import { formatDate } from '@/lib/dates'
import { participantFullName, stageDescription } from '@/lib/engine/labels'
import MatchStatus from './MatchStatus'

interface Props {
  rows: { competitionData: CompetitionData; match: Match }[]
  live: Record<string, any>
  onSeeAll: () => void
}

export default function RecentMatches({ rows, live, onSeeAll }: Props) {
  return (
    <Card shadow="sm" className="mt-4">
      <CardHeader className="justify-between px-5 pt-5">
        <h3 className="font-medium text-default-600">Matchs récents</h3>
        <Button color="primary" onPress={onSeeAll}>Voir les matchs</Button>
      </CardHeader>
      <CardBody className="px-5 pb-5">
        <Table aria-label="Matchs récents" removeWrapper>
          <TableHeader>
            <TableColumn>Étape</TableColumn><TableColumn>Match</TableColumn><TableColumn>Jour</TableColumn>
            <TableColumn>Statut</TableColumn><TableColumn>Score</TableColumn>
          </TableHeader>
          <TableBody emptyContent="Aucun match pour l’instant. Lancez la compétition depuis l’onglet Pools.">
            {rows.map(({ competitionData, match }) => (
              <TableRow key={match.id}>
                <TableCell>{stageDescription(competitionData, match.stage)}</TableCell>
                <TableCell>{participantFullName(competitionData, match.participantAId)} vs {participantFullName(competitionData, match.participantBId)}</TableCell>
                <TableCell>{formatDate(match.scheduledDay)}</TableCell>
                <TableCell><MatchStatus match={match} isLive={!!live[match.id]} /></TableCell>
                <TableCell>{match.isDone ? `${match.finalScoreA.toFixed(2)} – ${match.finalScoreB.toFixed(2)}` : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardBody>
    </Card>
  )
}
