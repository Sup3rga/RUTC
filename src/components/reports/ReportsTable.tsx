import { useState } from 'react'
import { Button, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import { FileSpreadsheet } from 'lucide-react'
import { save } from '@tauri-apps/plugin-dialog'
import type { CompetitionData } from '@/types'
import { buildBonusWorkbook } from '@/lib/excel'
import { writeFileBytes } from '@/lib/database'
import { participantMatches } from '@/lib/search'
import PaginationBar, { usePaged } from '@/components/common/TablePagination'

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'competition'

/** Bonus accumulés par participant (MCA 3) : recherche, pagination et export Excel. */
export default function ReportsTable({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  const [message, setMessage] = useState('')
  const participants = [...competitionData.participants]
    .sort((a, b) => b.bonusPoints - a.bonusPoints)
    .filter((p) => participantMatches(p, query))
  const paged = usePaged(participants, query)

  const exportExcel = async () => {
    setMessage('')
    try {
      const path = await save({ defaultPath: `bonus-${slug(competitionData.competition.name)}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }] })
      if (!path) return
      await writeFileBytes(path, buildBonusWorkbook(competitionData))
      setMessage(`Rapport exporté : ${path}`)
    } catch (e) {
      setMessage(`Erreur : ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <>
      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Bonus accumulés par participant</h3>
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
              <TableCell className="font-semibold tabular-nums">{p.bonusPoints} pt{p.bonusPoints > 1 ? 's' : ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  )
}
