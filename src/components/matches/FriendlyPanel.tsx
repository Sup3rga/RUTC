import { useState } from 'react'
import { Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react'
import { Handshake } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { currentDate } from '@/lib/dates'
import { addFriendlyMatch, cleanFullName, friendlyOptionsOf } from '@/lib/engine/friendly'
import Section from '@/components/common/Section'
import NumberField from '@/components/common/NumberField'

const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Matchs amicaux : autorisation pour les postes Station, durées, et programmation depuis le Manager. */
export default function FriendlyPanel({ competitionData, selectedDay }: { competitionData: CompetitionData; selectedDay: string }) {
  const options = friendlyOptionsOf(competitionData)
  const [isOpen, setIsOpen] = useState(false)
  const [nameA, setNameA] = useState('')
  const [nameB, setNameB] = useState('')
  const [day, setDay] = useState(selectedDay)
  const [time, setTime] = useState(nowTime())
  const [error, setError] = useState('')

  const setOption = (fn: (o: ReturnType<typeof friendlyOptionsOf>) => void) =>
    updateActiveCompetition((data) => { const o = friendlyOptionsOf(data); fn(o); data.friendlyOptions = o })

  const open = () => { setNameA(''); setNameB(''); setDay(selectedDay || currentDate()); setTime(nowTime()); setError(''); setIsOpen(true) }
  const create = () => {
    const a = cleanFullName(nameA)
    const b = cleanFullName(nameB)
    if (!a || !b) return setError('Saisissez le nom complet (prénom et nom) des deux participants.')
    if (a.toLowerCase() === b.toLowerCase()) return setError('Les deux participants doivent être différents.')
    if (!day) return setError('Choisissez une date.')
    updateActiveCompetition((data) => { addFriendlyMatch(data, a, b, day, time || '11:40') })
    setIsOpen(false)
  }

  return (
    <>
      <Section title="Matchs amicaux">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Switch isSelected={options.enabled} onValueChange={(v) => setOption((o) => { o.enabled = v })}>
            Autoriser les matchs amicaux sur les postes Station
          </Switch>
          <Button color="primary" startContent={<Handshake size={16} />} onPress={open}>Programmer un match amical</Button>
        </div>
        <p className="text-sm text-default-500">
          Désactivée, l'option masque seulement l'onglet « Match amical » des postes Station : le Manager peut toujours programmer des matchs amicaux.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField className="w-44" label="Partie 1 (secondes)" step={1} min={1} value={options.part1DurationSeconds} onChange={(n) => setOption((o) => { o.part1DurationSeconds = Math.max(1, Math.round(n ?? 180)) })} />
          <NumberField className="w-44" label="Partie 2 (secondes)" step={1} min={1} value={options.part2DurationSeconds} onChange={(n) => setOption((o) => { o.part2DurationSeconds = Math.max(1, Math.round(n ?? 120)) })} />
          <NumberField className="w-52" label="Séance partie 1 (s, 0 = libre)" step={1} min={0} value={options.part1SessionSeconds} onChange={(n) => setOption((o) => { o.part1SessionSeconds = Math.max(0, Math.round(n ?? 0)) })} />
        </div>
      </Section>

      <Modal isOpen={isOpen} onOpenChange={setIsOpen} size="lg">
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>Programmer un match amical</ModalHeader>
              <ModalBody className="gap-3">
                <Input label="Nom complet du participant 1" variant="bordered" value={nameA} onValueChange={setNameA} autoComplete="off" />
                <Input label="Nom complet du participant 2" variant="bordered" value={nameB} onValueChange={setNameB} autoComplete="off" />
                <div className="flex flex-wrap gap-3">
                  <label className="grid gap-1 text-sm">Date <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-default-300 bg-content1 px-3 py-2" /></label>
                  <label className="grid gap-1 text-sm">Heure <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded-lg border border-default-300 bg-content1 px-3 py-2" /></label>
                </div>
                {error && <p className="text-sm text-danger">{error}</p>}
              </ModalBody>
              <ModalFooter>
                <Button variant="bordered" onPress={close}>Annuler</Button>
                <Button color="primary" onPress={create}>Programmer</Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
  )
}
