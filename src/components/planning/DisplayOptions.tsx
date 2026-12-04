import { Checkbox, CheckboxGroup } from '@heroui/react'
import type { CompetitionData, PlanDisplay } from '@/types'
import { updateActiveCompetition } from '@/lib/store'

const OPTIONS: { key: keyof PlanDisplay; label: string }[] = [
  { key: 'showCategory', label: 'Catégorie' },
  { key: 'showLabel', label: 'Label' },
  { key: 'showPool', label: 'Pool / étape' },
  { key: 'showClass', label: 'Classe' },
]

/** Choix des informations supplémentaires du planning (nom du participant et date : toujours affichés). */
export default function DisplayOptions({ competitionData }: { competitionData: CompetitionData }) {
  const value = OPTIONS.filter((o) => competitionData.competition.planDisplay[o.key]).map((o) => o.key)
  return (
    <CheckboxGroup
      className="no-print mb-4" orientation="horizontal"
      label="Informations affichées en plus du nom et de la date"
      value={value}
      onValueChange={(keys) => updateActiveCompetition((x) => { OPTIONS.forEach((o) => { x.competition.planDisplay[o.key] = keys.includes(o.key) }) })}
    >
      {OPTIONS.map((o) => <Checkbox key={o.key} value={o.key}>{o.label}</Checkbox>)}
    </CheckboxGroup>
  )
}
