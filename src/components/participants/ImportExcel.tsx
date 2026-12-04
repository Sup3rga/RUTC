import { useRef, useState } from 'react'
import { Button, Chip, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@heroui/react'
import { FileSpreadsheet } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { readParticipants, type ImportResult } from '@/lib/excel'
import Section from '@/components/common/Section'

/**
 * Import Excel. Le label du fichier est conservé tel quel ; si la compétition ne
 * connaît pas ce label, le participant est exclu (la liste des exclus est affichée).
 */
export default function ImportExcel({ competitionData }: { competitionData: CompetitionData }) {
  const input = useRef<HTMLInputElement>(null)
  const [report, setReport] = useState<ImportResult | null>(null)

  const onFile = async (file?: File) => {
    if (!file) return
    try {
      const result = await readParticipants(file, competitionData.competition)
      updateActiveCompetition((data) => {
        data.pools = {}
        data.participants.push(...result.accepted.map((p) => ({ ...p, bonusPoints: 0 })))
      })
      setReport(result)
    } catch (e) {
      alert(`Fichier illisible : ${e instanceof Error ? e.message : e}`)
    } finally {
      if (input.current) input.current.value = ''
    }
  }

  return (
    <Section title="Importer depuis Excel">
      <p className="text-sm text-default-500">Colonnes : code, nom, prenom, section, classe, label, level.</p>
      <div>
        <Button variant="bordered" isDisabled={competitionData.isStarted} startContent={<FileSpreadsheet size={16} />} onPress={() => input.current?.click()}>
          Choisir un fichier
        </Button>
        <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>

      <Modal isOpen={!!report} onOpenChange={(o) => !o && setReport(null)} scrollBehavior="inside">
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>Résultat de l'import</ModalHeader>
              <ModalBody>
                <p><Chip color="success" variant="flat">{report?.accepted.length} importé(s)</Chip>{' '}
                  <Chip color={report?.rejected.length ? 'danger' : 'default'} variant="flat">{report?.rejected.length} exclu(s)</Chip></p>
                {report?.rejected.map((r, i) => <p key={i} className="text-sm"><b>{r.name}</b> — {r.reason}</p>)}
              </ModalBody>
              <ModalFooter><Button color="primary" onPress={close}>Fermer</Button></ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </Section>
  )
}
