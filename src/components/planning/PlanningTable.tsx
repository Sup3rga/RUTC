import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import type { CompetitionData, Match } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { currentDate, formatDate } from '@/lib/dates'
import { matchDetails, participantFullName } from '@/lib/engine/labels'
import DateField from '@/components/common/DateField'
import PaginationBar, { usePaged } from '@/components/common/TablePagination'

/**
 * Tableau du planning. Le nom des participants et la date sont toujours présents ;
 * les autres colonnes dépendent de la configuration (competition.competition.planDisplay).
 * La date d'un match non terminé se modifie à la main.
 * 
 * MCA 5 : colonnes remplacées par Antagoniste | vs | Protagoniste.
 * MCA 6 : image d'entête imprimée en haut du planning.
 */
export default function PlanningTable({ competitionData, rows, resetKey, printMode }: { competitionData: CompetitionData; rows: Match[]; resetKey: string; printMode: boolean }) {
  const paged = usePaged(rows, resetKey)
  const shown = printMode ? rows : paged.slice
  const plan = competitionData.competition.planDisplay
  const columns = [
    { key: 'date', label: 'Date' },
    { key: 'antagonist', label: 'Antagoniste' },
    { key: 'versus', label: 'vs' },
    { key: 'protagonist', label: 'Protagoniste' },
    ...(plan.showCategory ? [{ key: 'category', label: 'Catégorie' }] : []),
    ...(plan.showLabel ? [{ key: 'label', label: 'Label' }] : []),
    ...(plan.showPool ? [{ key: 'pool', label: 'Pool / étape' }] : []),
    ...(plan.showClass ? [{ key: 'class', label: 'Classe' }] : []),
    { key: 'result', label: 'Résultat' },
  ]

  // Aucune contrainte sur la date (week-ends, périodes d'inactivité, fin de compétition…), sauf : pas vers le passé.
  const setDay = (id: string, iso: string) => {
    if (iso && iso < currentDate()) return alert('Impossible de choisir une date passée.')
    void updateActiveCompetition((data) => { const match = data.matches.find((k) => k.id === id)!; if (iso) match.scheduledDay = iso; else delete match.scheduledDay })
  }

  const cell = (match: Match, key: string) => {
    const info = matchDetails(competitionData, match)
    if (key === 'date') {
      if (match.isDone || printMode) return formatDate(match.scheduledDay)
      return (
        <>
          <span className="hidden print:inline">{formatDate(match.scheduledDay)}</span>
          <div className="print:hidden">
            <DateField size="sm" className="w-56" label="Date du match" value={match.scheduledDay || ''}
              min={currentDate()} onChange={(iso) => setDay(match.id, iso)} />
          </div>
        </>
      )
    }
    if (key === 'versus') return 'vs'
    if (key === 'antagonist') return participantFullName(competitionData, match.participantAId)
    if (key === 'protagonist') return participantFullName(competitionData, match.participantBId)
    if (key === 'result') return match.isDone ? `${match.finalScoreA.toFixed(2)} – ${match.finalScoreB.toFixed(2)}` : '—'
    return (info as any)[key] || '—'
  }

  return (
    <>
      {/* Lignes passées en « children » (pas en `items`) : les matchs sont modifiés sur place, une collection
          en cache ne rafraîchirait pas les dates après la planification automatique. */}
      <Table className="planning-print-table print:border-collapse print:[&_th]:border print:[&_th]:border-black print:[&_td]:border print:[&_td]:border-black" aria-label="Planning des matchs" bottomContent={printMode ? null : <PaginationBar paged={paged} />}>
        <TableHeader columns={columns}>{(c) => <TableColumn key={c.key} className="print-exact print:border print:border-black print:bg-gray-200 print:text-black">{c.label}</TableColumn>}</TableHeader>
        <TableBody emptyContent="Aucun match à afficher.">
          {shown.map((match) => (
            <TableRow key={`${match.id}|${match.scheduledDay || ''}|${match.isDone}`}>
              {columns.map((c) => <TableCell key={c.key} className={`print:border print:border-black ${c.key === 'antagonist' || c.key === 'protagonist' ? 'font-medium' : ''}`}>{cell(match, c.key)}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  )
}
