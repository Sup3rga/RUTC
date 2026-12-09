import { useState } from 'react'
import { Button, Input } from '@heroui/react'
import type { CompetitionData, Section as Sec } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { resetCompetition } from '@/lib/factory'
import Section from '@/components/common/Section'

/** Une ligne : nom de la section + classes admises. */
function SectionRow({ section }: { section: Sec }) {
  const [classes, setClasses] = useState(section.classes.join(','))
  const edit = (fn: (s: Sec) => void) => updateActiveCompetition((data) => fn(data.competition.sections.find((s) => s.id === section.id)!))
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Input label="Nom de la section" variant="bordered" value={section.name} onValueChange={(v) => edit((s) => { s.name = v })} />
      <Input label="Classes admises (séparées par des virgules ; vide = toutes)" variant="bordered" value={classes} onValueChange={setClasses}
        onBlur={() => edit((s) => { s.classes = classes.split(',').map((z) => z.trim()).filter(Boolean) })} />
    </div>
  )
}

export default function SectionsEditor({ competitionData }: { competitionData: CompetitionData }) {
  const addSecond = () =>
    updateActiveCompetition((data) => {
      data.competition.sections.push({ id: 's2', name: 'Section 2', classes: [] })
      // La même catégorie est distribuée à la nouvelle section (réglages par défaut).
      data.competition.categories.forEach((c) => { c.rules.s2 = { isActive: true, minScore: 0, maxScore: 100, part1DurationSeconds: 180, part2DurationSeconds: 120, part1SessionSeconds: 30 } })
      resetCompetition(data)
    })

  const removeSecond = () => {
    if (competitionData.participants.some((p) => p.sectionId === 's2')) return alert('Des participants appartiennent à la section 2.')
    updateActiveCompetition((data) => { data.competition.sections = data.competition.sections.filter((s) => s.id !== 's2'); data.competition.categories.forEach((c) => delete c.rules.s2); resetCompetition(data) })
  }

  return (
    <Section title="Sections (2 au maximum)">
      {competitionData.competition.sections.map((s) => <SectionRow key={s.id} section={s} />)}
      <div className="flex gap-2">
        {competitionData.competition.sections.length < 2 && <Button variant="bordered" isDisabled={competitionData.isStarted} onPress={addSecond}>Ajouter une 2ᵉ section</Button>}
        {competitionData.competition.sections.length === 2 && <Button color="danger" variant="flat" isDisabled={competitionData.isStarted} onPress={removeSecond}>Retirer la 2ᵉ section</Button>}
      </div>
    </Section>
  )
}
