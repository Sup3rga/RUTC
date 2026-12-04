import { useState } from 'react'
import { Button, Input } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { generateId } from '@/lib/factory'
import Section from '@/components/common/Section'
import SimpleSelect from '@/components/common/SimpleSelect'

export default function ParticipantForm({ competitionData }: { competitionData: CompetitionData }) {
  const empty = { code: '', lastName: '', firstName: '', className: '', label: '', level: '0' }
  const [form, setForm] = useState(empty)
  const [selectedSection, setSelectedSection] = useState(competitionData.competition.sections[0].id)
  const setField = (key: keyof typeof empty) => (value: string) => setForm({ ...form, [key]: value })

  const addParticipant = () => {
    if (!form.lastName.trim()) return alert('Le nom est obligatoire.')
    if (!form.label) return alert('Choisissez un label : il n’est jamais attribué automatiquement.')
    updateActiveCompetition((data) => {
      data.pools = {} // les pools seront recalculés avec le nouveau participant
      data.participants.push({
        id: generateId(),
        ...form,
        sectionId: selectedSection,
        level: Number(form.level.replace(',', '.')) || 0,
        bonusPoints: 0, // MCA 3 : bonus initial à zéro
      })
    })
    setForm(empty)
  }

  return (
    <Section title="Ajouter un participant">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Input label="Code" variant="bordered" value={form.code} onValueChange={setField('code')} isDisabled={competitionData.isStarted} />
        <Input label="Nom" variant="bordered" value={form.lastName} onValueChange={setField('lastName')} isDisabled={competitionData.isStarted} />
        <Input label="Prénom" variant="bordered" value={form.firstName} onValueChange={setField('firstName')} isDisabled={competitionData.isStarted} />
        <Input label="Classe" variant="bordered" value={form.className} onValueChange={setField('className')} isDisabled={competitionData.isStarted} />
        <SimpleSelect label="Section" value={selectedSection} onChange={setSelectedSection} isDisabled={competitionData.isStarted}
          options={competitionData.competition.sections.map((section) => ({ value: section.id, label: section.name }))} />
        <SimpleSelect label="Label" value={form.label} onChange={setField('label')} isDisabled={competitionData.isStarted}
          options={[{ value: '', label: '— Choisir —' }, ...competitionData.competition.labels.map((label) => ({ value: label, label: label }))]} />
        <Input label="Level" type="number" step="0.01" variant="bordered" value={form.level} onValueChange={setField('level')} isDisabled={competitionData.isStarted} />
        <div className="flex items-center"><Button color="primary" onPress={addParticipant} isDisabled={competitionData.isStarted}>Ajouter</Button></div>
      </div>
      {competitionData.isStarted && <p className="text-sm text-warning-600">La compétition est lancée : on ne peut plus ajouter de participants.</p>}
    </Section>
  )
}
