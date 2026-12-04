import { Button, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import type { AppState } from '@/types'
import { competitionStore } from '@/lib/store'
import { formatDate } from '@/lib/dates'

export default function CompetitionsTable({ state }: { state: AppState }) {
  const list = Object.values(state.competitions)
  return (
    <Table aria-label="Compétitions">
      <TableHeader>
        <TableColumn>Nom</TableColumn><TableColumn>Mode</TableColumn><TableColumn>Dates</TableColumn>
        <TableColumn>Participants</TableColumn><TableColumn>Avancement</TableColumn><TableColumn> </TableColumn>
      </TableHeader>
      <TableBody emptyContent="Aucune compétition.">
        {list.map((data) => (
          <TableRow key={data.competition.id}>
            <TableCell>{data.competition.name}</TableCell>
            <TableCell>{data.competition.mode === 'montante' ? 'La montée' : 'Tournoi'}</TableCell>
            <TableCell>{formatDate(data.competition.startDate)} → {formatDate(data.competition.endDate)}</TableCell>
            <TableCell>{data.participants.length}</TableCell>
            <TableCell>{data.matches.filter((m) => m.isDone).length}/{data.matches.length} matchs</TableCell>
            <TableCell>
              <Button size="sm" color="primary" variant={data.competition.id === state.currentCompetitionId ? 'solid' : 'bordered'}
                onPress={() => competitionStore.set?.(async (x) => { x.currentCompetitionId = data.competition.id })}>
                {data.competition.id === state.currentCompetitionId ? 'Active' : 'Activer'}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
