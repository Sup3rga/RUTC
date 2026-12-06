import { useState } from 'react'
import { Button, Chip } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { formatDate } from '@/lib/dates'
import { exportMatchLimits, readMatchLimits } from '@/lib/periods'
import Section from '@/components/common/Section'
import DateField from '@/components/common/DateField'
import NumberField from '@/components/common/NumberField'
import ImportExportButtons from '@/components/common/ImportExportButtons'

/**
 * Plafonds de matchs par intervalle de dates : entre deux dates, la planification automatique
 * ne place jamais plus de « qte_match » matchs au total. Import / export : debut, fin, qte_match.
 */
export default function MatchLimits({ competitionData }: { competitionData: CompetitionData }) {
  const limits = competitionData.matchLimits || []
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [quantity, setQuantity] = useState<number | null>(null)

  const sort = (list: NonNullable<CompetitionData['matchLimits']>) => list.sort((a, b) => a.startDate.localeCompare(b.startDate))

  const add = () => {
    if (!from || !to) return alert('Choisissez une date de début et une date de fin.')
    if (to < from) return alert('La date de fin doit être après la date de début.')
    if (quantity == null || quantity < 0) return alert('Indiquez le nombre maximum de matchs (0 ou plus).')
    updateActiveCompetition((data) => { data.matchLimits = sort([...(data.matchLimits || []), { startDate: from, endDate: to, maxMatches: Math.round(quantity) }]) })
    setFrom(''); setTo(''); setQuantity(null)
  }

  const importFile = async (file: File) => {
    try {
      const report = await readMatchLimits(file)
      if (report.accepted.length) updateActiveCompetition((data) => { data.matchLimits = sort([...(data.matchLimits || []), ...report.accepted]) })
      alert(`${report.accepted.length} intervalle(s) importé(s), ${report.rejected.length} ligne(s) ignorée(s).` + (report.rejected.length ? `\n\n${report.rejected.slice(0, 10).join('\n')}` : ''))
    } catch (e) { alert(`Fichier illisible : ${e instanceof Error ? e.message : e}`) }
  }
  const exportFile = async () => {
    try {
      const path = await exportMatchLimits(limits, competitionData.competition.name)
      if (path) alert(`Dates exportées dans ${path}`)
    } catch (e) { alert(`Export impossible : ${e instanceof Error ? e.message : e}`) }
  }

  return (
    <Section title="Dates à quantité de matchs limitée" className="no-print">
      <p className="text-sm text-default-500">Sur chaque intervalle, la planification automatique ne dépasse pas le nombre de matchs indiqué. Les dates choisies à la main ne sont pas bloquées.</p>
      <div className="flex flex-wrap gap-2">
        {limits.length === 0 && <span className="text-default-500">Aucune limite.</span>}
        {limits.map((l, i) => (
          <Chip key={i} variant="flat" onClose={() => updateActiveCompetition((data) => { data.matchLimits = (data.matchLimits || []).filter((_, k) => k !== i) })}>
            {formatDate(l.startDate)} → {formatDate(l.endDate)} : max {l.maxMatches} match{l.maxMatches > 1 ? 's' : ''}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <DateField className="w-60" label="Du" value={from} onChange={setFrom} />
        <DateField className="w-60" label="Au" value={to} min={from || undefined} onChange={setTo} />
        <NumberField className="mt-2 w-40" label="Matchs max." step={1} min={0} value={quantity} onChange={setQuantity} />
        <Button color="primary" className="mt-2" onPress={add}>Ajouter</Button>
      </div>
      <p className="text-sm text-default-500">Import / export Excel ou CSV : colonnes <b>debut</b>, <b>fin</b>, <b>qte_match</b> (dates AAAA-MM-JJ ou JJ/MM/AAAA).</p>
      <ImportExportButtons onImport={importFile} onExport={exportFile} canExport={limits.length > 0} />
    </Section>
  )
}
