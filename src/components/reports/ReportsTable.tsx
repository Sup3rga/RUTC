import { useState } from 'react'
import { Button, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import { FileSpreadsheet } from 'lucide-react'
import { save } from '@tauri-apps/plugin-dialog'
import type { CompetitionData } from '@/types'
import { buildBonusWorkbook } from '@/lib/excel'
import { writeFileBytes } from '@/lib/database'
import { participantMatches } from '@/lib/search'
import PaginationBar, { usePaged } from '@/components/common/TablePagination'
import DateField from '@/components/common/DateField'
import { determineMatchWinner, isDraw } from '@/lib/engine/scoring'

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'competition'

/** Bonus accumulés par participant (MCA 3) : recherche, pagination et export Excel. */
export default function ReportsTable({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  const [message, setMessage] = useState('')
  const [fromDate, setFromDate] = useState(competitionData.competition.startDate)
  const [toDate, setToDate] = useState(competitionData.competition.endDate)
  const totals = new Map(competitionData.participants.map((p) => [p.id, 0]))
  const config = competitionData.competition.bonusPoints
  competitionData.matches.filter((m) => m.isDone && m.validatedAt &&
    (!fromDate || m.validatedAt >= fromDate) && (!toDate || m.validatedAt <= toDate)
  ).forEach((m) => {
    // Les nouvelles validations conservent le bonus exact attribué à cette date.
    // Anciennes données : on reconstitue le montant selon la règle de bonus disponible.
    let bonusA = m.bonusPointsA
    let bonusB = m.bonusPointsB
    if (bonusA === undefined || bonusB === undefined) {
      bonusA = 0; bonusB = 0
      if (!(m.forfeitA && m.forfeitB)) {
        if (m.forfeitA) bonusB = config.pointsForVictory
        else if (m.forfeitB) bonusA = config.pointsForVictory
        else if (isDraw(m)) {
          bonusA = bonusB = Math.round((config.pointsForVictory + config.pointsForDefeat) / 2)
        } else {
          const winner = determineMatchWinner(competitionData.participants, m)
          if (winner === m.participantAId) {
            bonusA = config.pointsForVictory; bonusB = config.pointsForDefeat
          } else {
            bonusB = config.pointsForVictory; bonusA = config.pointsForDefeat
          }
        }
      }
    }
    totals.set(m.participantAId, (totals.get(m.participantAId) || 0) + (bonusA ?? 0))
    totals.set(m.participantBId, (totals.get(m.participantBId) || 0) + (bonusB ?? 0))
  })
  const participants = [...competitionData.participants]
    .sort((a, b) => (totals.get(b.id) || 0) - (totals.get(a.id) || 0))
    .filter((p) => participantMatches(p, query))
  const paged = usePaged(participants, query)

  const exportExcel = async () => {
    setMessage('')
    try {
      const path = await save({ defaultPath: `bonus-${slug(competitionData.competition.name)}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }] })
      if (!path) return
      const reportData = { ...competitionData, participants: competitionData.participants.map((p) => ({ ...p, bonusPoints: totals.get(p.id) || 0 })) }
      await writeFileBytes(path, buildBonusWorkbook(reportData))
      setMessage(`Rapport exporté : ${path}`)
    } catch (e) {
      setMessage(`Erreur : ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <>
      <div className="mb-3 mt-6 flex flex-wrap items-end justify-between gap-3">
        <h3 className="text-lg font-semibold">Bonus obtenus sur une période</h3>
        <div className="flex flex-wrap gap-3">
          <DateField label="Du" value={fromDate} onChange={setFromDate} />
          <DateField label="Au" value={toDate} min={fromDate || undefined} onChange={setToDate} />
        </div>
        <Button variant="bordered" startContent={<FileSpreadsheet size={16} />} isDisabled={!competitionData.participants.length} onPress={exportExcel}>Exporter en Excel</Button>
      </div>
      {message && <p className="mb-3 text-sm">{message}</p>}
      <Table aria-label="Rapports de bonus" bottomContent={<PaginationBar paged={paged} />}>
        <TableHeader>
          <TableColumn>Code</TableColumn><TableColumn>Nom</TableColumn><TableColumn>Prénom</TableColumn>
          <TableColumn>Section</TableColumn><TableColumn>Label</TableColumn><TableColumn>Bonus</TableColumn>
        </TableHeader>
        <TableBody emptyContent="Aucun participant.">
          {paged.slice.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.code}</TableCell>
              <TableCell>{p.lastName}</TableCell>
              <TableCell>{p.firstName}</TableCell>
              <TableCell>{competitionData.competition.sections.find((s) => s.id === p.sectionId)?.name}</TableCell>
              <TableCell>{p.label || '—'}</TableCell>
              <TableCell className="font-semibold tabular-nums">{totals.get(p.id) || 0} pt{(totals.get(p.id) || 0) > 1 ? 's' : ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  )
}
