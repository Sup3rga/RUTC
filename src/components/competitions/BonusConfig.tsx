import { useState } from 'react'
import { Button, Input } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import Section from '@/components/common/Section'

/** Configuration des points de bonus (MCA 3) : victoire, défaite, élimination. */
export default function BonusConfig({ competitionData }: { competitionData: CompetitionData }) {
  const config = competitionData.competition.bonusPoints
  const [victory, setVictory] = useState(String(config.pointsForVictory))
  const [defeat, setDefeat] = useState(String(config.pointsForDefeat))
  const [elimination, setElimination] = useState(String(config.pointsForElimination))

  const save = () => {
    updateActiveCompetition((data) => {
      data.competition.bonusPoints = {
        pointsForVictory: Number(victory) || 0,
        pointsForDefeat: Number(defeat) || 0,
        pointsForElimination: Number(elimination) || 0,
      }
    })
  }

  return (
    <Section title="Configuration des bonus (rapports)">
      <p className="text-sm text-default-500">Ces points n'interviennent pas dans les scores de match.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Input label="Points par victoire" type="number" value={victory} onValueChange={setVictory} />
        <Input label="Points par défaite" type="number" value={defeat} onValueChange={setDefeat} />
        <Input label="Points par élimination" type="number" value={elimination} onValueChange={setElimination} />
        <Button color="primary" onPress={save}>Enregistrer</Button>
      </div>
    </Section>
  )
}
