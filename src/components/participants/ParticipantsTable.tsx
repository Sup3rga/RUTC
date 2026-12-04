import { useState } from 'react'
import { Button, Chip, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react'
import { Ban, Trash2, Undo2 } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { resetCompetition } from '@/lib/factory'
import { findParticipantCategory } from '@/lib/engine/groups'
import { setParticipantForfeit } from '@/lib/engine/forfeit'
import PaginationBar, { usePaged } from '@/components/common/TablePagination'
import { participantMatches } from '@/lib/search'
import { askConfirm } from '@/components/common/ConfirmHost'
import ForfeitModal from './ForfeitModal'

/** Empêche le clic dans un champ de sélectionner la ligne du tableau. */
const stop = { onClick: (e: React.SyntheticEvent) => e.stopPropagation(), onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation() }

export default function ParticipantsTable({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  const [forfeitId, setForfeitId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const list = competitionData.participants.filter((p) => participantMatches(p, query))
  const paged = usePaged(list, query)
  const { isStarted } = competitionData
  const ids = [...selected].filter((id) => competitionData.participants.some((p) => p.id === id))

  const setLabel = (id: string, label: string) =>
    updateActiveCompetition((data) => { const p = data.participants.find((x) => x.id === id); if (p) { p.label = label; data.pools = {} } })

  // Avant le lancement : simple confirmation (pas de mot de passe)
  const bulkDelete = async () => {
    if (!(await askConfirm({ message: `Supprimer ${ids.length} participant(s) ?`, confirmLabel: 'Supprimer', danger: true }))) return
    updateActiveCompetition((data) => { data.participants = data.participants.filter((p) => !ids.includes(p.id)); resetCompetition(data) })
    setSelected(new Set())
  }

  const bulkForfeit = async (on: boolean) => {
    const message = on ? `Déclarer forfait ${ids.length} participant(s) pour tous leurs matchs à venir ?` : `Lever le forfait de ${ids.length} participant(s) ?`
    if (!(await askConfirm({ message, confirmLabel: on ? 'Déclarer forfait' : 'Lever le forfait', danger: on }))) return
    updateActiveCompetition((data) => ids.forEach((id) => setParticipantForfeit(data, id, 'all', on)))
    setSelected(new Set())
  }

  return (
    <>
      {ids.length > 0 && (
        <div className="no-print mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-divider bg-default-50 p-3">
          <b className="mr-2">{ids.length} sélectionné(s)</b>
          <Button size="sm" color="danger" variant="flat" startContent={<Ban size={14} />} onPress={() => bulkForfeit(true)}>Déclarer forfait</Button>
          <Button size="sm" variant="bordered" startContent={<Undo2 size={14} />} onPress={() => bulkForfeit(false)}>Lever le forfait</Button>
          {!isStarted && <Button size="sm" color="danger" startContent={<Trash2 size={14} />} onPress={bulkDelete}>Supprimer</Button>}
          {ids.length < list.length && <Button size="sm" variant="bordered" onPress={() => setSelected(new Set(list.map((p) => p.id)))}>Sélectionner les {list.length} (toutes les pages)</Button>}
          <Button size="sm" variant="light" onPress={() => setSelected(new Set())}>Tout désélectionner</Button>
        </div>
      )}
      <Table
        aria-label="Participants" selectionMode="multiple" selectedKeys={new Set(ids)}
        bottomContent={<PaginationBar paged={paged} />}
        onSelectionChange={(keys) => setSelected(keys === 'all' ? new Set(list.map((p) => p.id)) : new Set([...keys].map(String)))}
      >
        <TableHeader>
          <TableColumn>Code</TableColumn><TableColumn>Nom</TableColumn><TableColumn>Prénom</TableColumn>
          <TableColumn>Section</TableColumn><TableColumn>Classe</TableColumn><TableColumn>Label</TableColumn>
          <TableColumn>Level</TableColumn><TableColumn>Catégorie</TableColumn><TableColumn>Action</TableColumn>
        </TableHeader>
        <TableBody emptyContent="Aucun participant.">
          {paged.slice.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.code}</TableCell>
              <TableCell>{p.lastName} {p.forfeit && <Chip size="sm" color="danger" variant="flat">forfait</Chip>}</TableCell>
              <TableCell>{p.firstName}</TableCell>
              <TableCell>{competitionData.competition.sections.find((s) => s.id === p.sectionId)?.name}</TableCell>
              <TableCell>{p.className}</TableCell>
              <TableCell>
                {isStarted ? (p.label || '—') : (
                  <div {...stop}>
                    <select aria-label="Label" value={p.label} onChange={(e) => setLabel(p.id, e.target.value)}
                      className={`rounded-md border px-2 py-1 text-sm ${p.label ? 'border-divider' : 'border-warning bg-warning-50'}`}>
                      <option value="">— aucun —</option>
                      {competitionData.competition.labels.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                )}
              </TableCell>
              <TableCell>{p.level}</TableCell>
              <TableCell>{findParticipantCategory(competitionData, p)?.name || <Chip size="sm" color="warning" variant="flat">non admis</Chip>}</TableCell>
              <TableCell>
                {isStarted ? (
                  // Compétition lancée : suppression impossible, seulement le forfait
                  <Button size="sm" color="danger" variant="flat" onPress={() => setForfeitId(p.id)}>Forfait</Button>
                ) : (
                  <Button isIconOnly size="sm" color="danger" variant="light" aria-label="Supprimer"
                    onPress={() => updateActiveCompetition((data) => { data.participants = data.participants.filter((y) => y.id !== p.id); resetCompetition(data) })}>
                    <Trash2 size={16} />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ForfeitModal participantId={forfeitId} onClose={() => setForfeitId(null)} />
    </>
  )
}
