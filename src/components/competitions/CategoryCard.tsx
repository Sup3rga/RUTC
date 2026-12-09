import { Button, Card, CardBody, CardHeader, Input, Switch } from '@heroui/react'
import { Trash2 } from 'lucide-react'
import type { Category, CategoryRule, CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { resetCompetition } from '@/lib/factory'
import { askConfirm } from '@/components/common/ConfirmHost'
import NumberField from '@/components/common/NumberField'

interface Props { competitionData: CompetitionData; category: Category }

/** Une catégorie : nom modifiable + réglages indépendants pour chaque section. */
export default function CategoryCard({ competitionData, category }: Props) {
  const edit = (fn: (c: Category) => void, reset = false) =>
    updateActiveCompetition((data) => { fn(data.competition.categories.find((c) => c.id === category.id)!); if (reset) resetCompetition(data) })

  // min / max / activation changent la répartition des participants : interdits une fois lancée
  const setRule = (sectionId: string, patch: Partial<CategoryRule>, reset: boolean) =>
    edit((c) => Object.assign(c.rules[sectionId], patch), reset)

  return (
    <Card shadow="sm" className="mb-3">
      <CardHeader className="gap-3 px-5 pt-5">
        <Input className="max-w-xs" label="Nom de la catégorie" variant="bordered" value={category.name}
          onValueChange={(v) => edit((c) => { c.name = v })} />
        <div className="flex-1" />
        <Button isIconOnly color="danger" variant="flat" aria-label="Supprimer la catégorie" isDisabled={competitionData.isStarted}
          onPress={async () => { if (await askConfirm({ message: `Supprimer la catégorie « ${category.name} » ?`, confirmLabel: 'Supprimer', danger: true })) updateActiveCompetition((data) => { data.competition.categories = data.competition.categories.filter((c) => c.id !== category.id); resetCompetition(data) }) }}>
          <Trash2 size={16} />
        </Button>
      </CardHeader>
      <CardBody className="gap-3 px-5 pb-5">
        {competitionData.competition.sections.map((section) => {
          const rule = category.rules[section.id] || { isActive: false, minScore: 0, maxScore: 100, part1DurationSeconds: 180, part2DurationSeconds: 120, part1SessionSeconds: 0 }
          return (
            <div key={section.id} className="grid grid-cols-2 items-center gap-3 md:grid-cols-[180px_repeat(5,1fr)]">
              <Switch size="sm" isSelected={rule.isActive} isDisabled={competitionData.isStarted} onValueChange={(isActive) => setRule(section.id, { isActive }, true)}>{section.name}</Switch>
              <NumberField label="Score min" value={rule.minScore} isDisabled={!rule.isActive || competitionData.isStarted} onChange={(n) => setRule(section.id, { minScore: n ?? 0 }, true)} />
              <NumberField label="Score max" value={rule.maxScore} isDisabled={!rule.isActive || competitionData.isStarted} onChange={(n) => setRule(section.id, { maxScore: n ?? 0 }, true)} />
              <NumberField label="Durée partie 1 (s)" step={1} value={rule.part1DurationSeconds} isDisabled={!rule.isActive} onChange={(n) => setRule(section.id, { part1DurationSeconds: n ?? 0 }, false)} />
              <NumberField label="Séance partie 1 (s, 0 = libre)" step={1} min={0} value={rule.part1SessionSeconds ?? 0} isDisabled={!rule.isActive} onChange={(n) => setRule(section.id, { part1SessionSeconds: n ?? 0 }, false)} />
              <NumberField label="Durée partie 2 (s)" step={1} value={rule.part2DurationSeconds} isDisabled={!rule.isActive} onChange={(n) => setRule(section.id, { part2DurationSeconds: n ?? 0 }, false)} />
            </div>
          )
        })}
      </CardBody>
    </Card>
  )
}
