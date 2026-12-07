import { useState } from 'react'
import { Input, Checkbox } from '@heroui/react'
import type { CompetitionData, CompetitionMode, PoolMode, PoolSchedulingOrder } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { parseLabels, resetCompetition } from '@/lib/factory'
import Section from '@/components/common/Section'
import DateField from '@/components/common/DateField'
import SimpleSelect from '@/components/common/SimpleSelect'

const POOL_MODES = [{ value: 'strict', label: 'Strict (pools de taille fixe)' }, { value: 'permissive', label: 'Permissif (évite les pools de 2)' }]
const POOL_ORDERS = [{ value: 'ascending', label: 'Croissant (niveaux élevés d’abord)' }, { value: 'descending', label: 'Décroissant (niveaux faibles d’abord)' }, { value: 'random', label: 'Aléatoire' }]
const MODES = [{ value: 'montante', label: 'La montée' }, { value: 'tournoi', label: 'Tournoi' }]

export default function CompetitionSettings({ competitionData }: { competitionData: CompetitionData }) {
  const competition = competitionData.competition
  const [labels, setLabels] = useState(competition.labels.join(','))

  return (
    <Section title={`Configuration de « ${competition.name} »`}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Input label="Nom" variant="bordered" value={competition.name} onValueChange={(v) => updateActiveCompetition((x) => { x.competition.name = v })} />
        <DateField label="Date de début" value={competition.startDate} onChange={(v) => updateActiveCompetition((x) => { x.competition.startDate = v })} />
        <DateField label="Date de fin" value={competition.endDate} min={competition.startDate || undefined} onChange={(v) => updateActiveCompetition((x) => { x.competition.endDate = v })} />
        <SimpleSelect label="Mode" value={competition.mode} options={MODES} isDisabled={competitionData.isStarted}
          onChange={(v) => updateActiveCompetition((x) => { x.competition.mode = v as CompetitionMode; resetCompetition(x) })} />
        <Input label="Personnes par pool (tournoi)" type="number" variant="bordered" value={String(competition.poolSize)} isDisabled={competitionData.isStarted}
          onValueChange={(v) => updateActiveCompetition((x) => { x.competition.poolSize = Math.max(3, Number(v) || 3); x.pools = {} })} />
        <SimpleSelect label="Mode des pools (tournoi)" value={competition.poolMode || 'strict'} options={POOL_MODES} isDisabled={competitionData.isStarted}
          onChange={(v) => updateActiveCompetition((x) => { x.competition.poolMode = v as PoolMode; x.pools = {} })} />
        <Checkbox isSelected={competition.poolHomeAndAway ?? false} isDisabled={competitionData.isStarted} onValueChange={(v) => updateActiveCompetition((x) => { x.competition.poolHomeAndAway = v; resetCompetition(x) })}>Matchs aller-retour pour la phase initiale</Checkbox>
        {(competition.mode === 'montante' || competition.canonicalPoolCount) && (
          <Checkbox isSelected={competition.finalsHomeAndAway ?? false} isDisabled={competitionData.isStarted} onValueChange={(v) => updateActiveCompetition((x) => { x.competition.finalsHomeAndAway = v; resetCompetition(x) })}>Matchs aller-retour pour les phases finales</Checkbox>
        )}
        {competition.mode === 'tournoi' && (
          <>
            <Checkbox isSelected={competition.canonicalPoolCount ?? false} isDisabled={competitionData.isStarted} onValueChange={(v) => updateActiveCompetition((x) => { x.competition.canonicalPoolCount = v; x.pools = {} })}>
              Imposer un nombre canonique total par catégorie (poolSize × 2ⁿ)
            </Checkbox>
            <Checkbox isSelected={competition.preemptivePoolScheduling ?? true}
              isDisabled={competitionData.isStarted}
              onValueChange={(v) => updateActiveCompetition((x) => { x.competition.preemptivePoolScheduling = v })}>
              Prioriser le premier match de chaque pool
            </Checkbox>
            <SimpleSelect label="Ordre de priorité des pools" value={competition.poolSchedulingOrder || 'ascending'}
              options={POOL_ORDERS} isDisabled={competitionData.isStarted || competition.preemptivePoolScheduling === false}
              onChange={(v) => updateActiveCompetition((x) => { x.competition.poolSchedulingOrder = v as PoolSchedulingOrder })} />
          </>
        )}
        <Input label="Labels (séparés par des virgules)" variant="bordered" value={labels} onValueChange={setLabels}
          onBlur={() => updateActiveCompetition((x) => { x.competition.labels = parseLabels(labels) })} />
      </div>
    </Section>
  )
}
