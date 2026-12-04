import { useState } from 'react'
import { Button, Input } from '@heroui/react'
import type { CompetitionMode, PoolMode } from '@/types'
import { competitionStore } from '@/lib/store'
import { newCompetition } from '@/lib/factory'
import { LoadingModal } from '@/components/common/LoadingModal'
import Section from '@/components/common/Section'
import DateField from '@/components/common/DateField'
import SimpleSelect from '@/components/common/SimpleSelect'

const POOL_MODES = [{ value: 'strict', label: 'Strict (pools de taille fixe)' }, { value: 'permissive', label: 'Permissif (évite les pools de 2)' }]
const MODES = [{ value: 'montante', label: 'La montée' }, { value: 'tournoi', label: 'Tournoi' }]

export default function CreateCompetitionForm() {
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '', mode: 'montante' as CompetitionMode, poolSize: 3, poolMode: 'strict' as PoolMode, labels: 'A,B' })
  const [isCreating, setIsCreating] = useState(false)

  const create = async () => {
    if (!form.name.trim()) return alert('Donnez un nom à la compétition.')
    setIsCreating(true)
    try {
      const data = newCompetition(form)
      await competitionStore.set((state) => { state.competitions[data.competition.id] = data; state.currentCompetitionId = data.competition.id })
      setForm({ ...form, name: '' })
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <>
      <LoadingModal isOpen={isCreating} onClose={() => setIsCreating(false)} title="Création de compétition" />
      <Section title="Nouvelle compétition">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Input label="Nom" variant="bordered" value={form.name} onValueChange={(name) => setForm({ ...form, name })} />
          <DateField label="Date de début" value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} />
          <DateField label="Date de fin" value={form.endDate} min={form.startDate || undefined} onChange={(endDate) => setForm({ ...form, endDate })} />
          <SimpleSelect label="Mode" value={form.mode} options={MODES} onChange={(mode) => setForm({ ...form, mode: mode as CompetitionMode })} />
          <Input label="Labels (séparés par des virgules)" variant="bordered" value={form.labels} onValueChange={(labels) => setForm({ ...form, labels })} />
          <Input label="Personnes par pool (tournoi, min 3)" type="number" variant="bordered" value={String(form.poolSize)} onValueChange={(v) => setForm({ ...form, poolSize: Number(v) })} />
          <SimpleSelect label="Mode des pools (tournoi)" value={form.poolMode} options={POOL_MODES} onChange={(poolMode) => setForm({ ...form, poolMode: poolMode as PoolMode })} />
        </div>
        <div><Button color="primary" onPress={create}>Créer la compétition</Button></div>
      </Section>
    </>
  )
}
