import { useState } from 'react'
import { Button, Checkbox, CheckboxGroup, Input } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { resetCompetition, generateId } from '@/lib/factory'

/**
 * Création d'une catégorie : on donne seulement son nom et les sections concernées.
 * La catégorie est ensuite distribuée aux sections cochées ; chaque section aura ses
 * propres réglages (score min/max, durées) modifiables dans la carte de la catégorie.
 */
export default function AddCategory({ competitionData }: { competitionData: CompetitionData }) {
  const [name, setName] = useState('')
  const [sectionIds, setSectionIds] = useState<string[]>(competitionData.competition.sections.map((section) => section.id))

  const add = () => {
    if (!name.trim()) return alert('Donnez un nom à la catégorie.')
    if (!sectionIds.length) return alert('Choisissez au moins une section.')
    updateActiveCompetition((data) => {
      const rules: Record<string, any> = {}
      data.competition.sections.forEach((section) => { rules[section.id] = { isActive: sectionIds.includes(section.id), minScore: 0, maxScore: 100, part1DurationSeconds: 180, part2DurationSeconds: 120, part1SessionSeconds: 30 } })
      data.competition.categories.push({ id: 'c' + generateId(), name: name.trim(), rules })
      resetCompetition(data)
    })
    setName('')
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <Input className="max-w-xs" label="Nom de la catégorie" variant="bordered" value={name} onValueChange={setName} />
      {competitionData.competition.sections.length > 1 && (
        <CheckboxGroup orientation="horizontal" label="Pour quelles sections ?" value={sectionIds} onValueChange={setSectionIds}>
          {competitionData.competition.sections.map((section) => <Checkbox key={section.id} value={section.id}>{section.name}</Checkbox>)}
        </CheckboxGroup>
      )}
      <Button color="primary" isDisabled={competitionData.isStarted} onPress={add}>Ajouter la catégorie</Button>
    </div>
  )
}
