import { useState } from 'react'
import { Button } from '@heroui/react'
import { CalendarCheck, Eraser, Printer } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { planMatches } from '@/lib/engine/schedule'
import NumberField from '@/components/common/NumberField'
import Snackbar, { nextPaint } from '@/components/common/Snackbar'

interface Props { competitionData: CompetitionData; maxMatchesPerDay: number; onMaxMatchesPerDay: (n: number) => void; onPrint: () => void }

export default function PlanningToolbar({ competitionData, maxMatchesPerDay, onMaxMatchesPerDay, onPrint }: Props) {
  const [busy, setBusy] = useState('')

  /**
   * Exécute l'opération en asynchrone : le loader s'affiche d'abord, le calcul se fait ensuite,
   * puis le loader reste jusqu'à ce que la vue ait réellement affiché les nouvelles dates.
   */
  const run = async (text: string, job: () => void) => {
    setBusy(text)
    await nextPaint() // laisse le loader apparaître avant le travail lourd
    try { job() } finally {
      await nextPaint() // attend l'affichage des nouvelles dates
      setBusy('')
    }
  }

  const plan = async () => {
    let result = { unplaced: 0, perDay: maxMatchesPerDay }
    await run('Planification en cours…', () => { void updateActiveCompetition((data) => { result = planMatches(data, maxMatchesPerDay) }) })
    // Jours insuffisants : le nombre de matchs par jour a été augmenté automatiquement
    if (result.perDay > maxMatchesPerDay) {
      onMaxMatchesPerDay(result.perDay)
      alert(`Les jours disponibles ne suffisaient pas : le nombre de matchs par jour est passé de ${maxMatchesPerDay} à ${result.perDay}.`)
    }
    if (result.unplaced) alert(`${result.unplaced} match(s) n’ont pas pu être placés (aucun jour disponible, même en augmentant le nombre de matchs par jour). Donnez-leur une date à la main ou allongez la période.`)
  }
  const clear = () => run('Effacement du planning…', () => {
    void updateActiveCompetition((data) => data.matches.forEach((m) => { if (!m.isDone) delete m.scheduledDay }))
  })

  return (
    <>
      <Snackbar open={!!busy} text={busy} />
      <div className="no-print mb-4 flex flex-wrap items-end gap-3">
        <NumberField className="w-40" label="Matchs par jour" step={1} min={1} value={maxMatchesPerDay} onChange={(n) => onMaxMatchesPerDay(Math.max(1, n || 1))} />
        <NumberField className="w-44" label="Jours de repos min." step={1} min={0} value={competitionData.competition.minRestDays || 0}
          onChange={(n) => { void updateActiveCompetition((data) => { data.competition.minRestDays = Math.max(0, Math.round(n || 0)) }) }} />
        <Button color="primary" startContent={<CalendarCheck size={16} />} isDisabled={!competitionData.matches.length || !!busy} onPress={plan}>Planifier les matchs en attente</Button>
        <Button color="danger" variant="flat" startContent={<Eraser size={16} />} isDisabled={!!busy} onPress={clear}>Effacer le planning</Button>
        <Button variant="bordered" startContent={<Printer size={16} />} onPress={onPrint}>Imprimer / PDF</Button>
      </div>
    </>
  )
}
