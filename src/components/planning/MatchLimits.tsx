import { useState } from 'react'
import { Button, Chip } from '@heroui/react'
import type { CompetitionData, MatchLimitScope } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { formatDate } from '@/lib/dates'
import { exportMatchLimits, readMatchLimits } from '@/lib/periods'
import Section from '@/components/common/Section'
import DateField from '@/components/common/DateField'
import NumberField from '@/components/common/NumberField'
import ImportExportButtons from '@/components/common/ImportExportButtons'

/**
 * Plafonds de matchs : total sur l'intervalle, par jour, ou par jours de semaine sélectionnés.
 */
export default function MatchLimits({ competitionData }: { competitionData: CompetitionData }) {
  const limits = competitionData.matchLimits || []
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [quantity, setQuantity] = useState<number | null>(null)
  const [scope, setScope] = useState<MatchLimitScope>('interval')
  const [weekdays, setWeekdays] = useState<number[]>([4])
  const dayNames = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']

  const sort = (list: NonNullable<CompetitionData['matchLimits']>) => list.sort((a, b) => a.startDate.localeCompare(b.startDate))

  const add = () => {
    if (!from || !to) return alert('Choisissez une date de début et une date de fin.')
    if (to < from) return alert('La date de fin doit être après la date de début.')
    if (quantity == null || quantity < 0) return alert('Indiquez le nombre maximum de matchs (0 ou plus).')
    if (scope === 'weekdays' && weekdays.length === 0) return alert('Choisissez au moins un jour de la semaine.')
    updateActiveCompetition((data) => { data.matchLimits = sort([...(data.matchLimits || []), { startDate: from, endDate: to, maxMatches: Math.round(quantity), scope, ...(scope === 'weekdays' ? { weekdays: [...weekdays] } : {}) }]) })
    setFrom(''); setTo(''); setQuantity(null); setScope('interval')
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
      <p className="text-sm text-default-500">Le plafond s’applique au total de l’intervalle, à chaque jour, ou aux jours de semaine sélectionnés. Les dates choisies à la main ne sont pas bloquées.</p>
      <div className="flex flex-wrap gap-2">
        {limits.length === 0 && <span className="text-default-500">Aucune limite.</span>}
        {limits.map((l, i) => (
          <Chip key={i} variant="flat" onClose={() => updateActiveCompetition((data) => { data.matchLimits = (data.matchLimits || []).filter((_, k) => k !== i) })}>
            {formatDate(l.startDate)} → {formatDate(l.endDate)} : {l.scope === 'daily' ? 'chaque jour' : l.scope === 'weekdays' ? (l.weekdays || []).map((d) => dayNames[d]).join(', ') : 'sur tout l’intervalle'} · max {l.maxMatches}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <DateField className="w-60" label="Du" value={from} onChange={setFrom} />
        <DateField className="w-60" label="Au" value={to} min={from || undefined} onChange={setTo} />
        <NumberField className="mt-2 w-40" label="Matchs max." step={1} min={0} value={quantity} onChange={setQuantity} />
        <div className="flex min-w-56 flex-col gap-2">
          <label className="text-sm font-medium">Application du plafond</label>
          <select className="rounded-medium border border-default-300 bg-transparent p-2 text-sm" value={scope} onChange={(e) => setScope(e.target.value as MatchLimitScope)}>
            <option value="interval">Une seule fois sur l’intervalle</option>
            <option value="daily">Chaque jour de l’intervalle</option>
            <option value="weekdays">Certains jours de la semaine</option>
          </select>
          {scope === 'weekdays' && <div className="flex flex-wrap gap-2">{dayNames.map((name, day) => <label key={day} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={weekdays.includes(day)} onChange={(e) => setWeekdays((old) => e.target.checked ? [...old, day] : old.filter((x) => x !== day))} />{name}</label>)}</div>}
        </div>
        <Button color="primary" className="mt-2" onPress={add}>Ajouter</Button>
      </div>
      <p className="text-sm text-default-500">Import / export : <b>debut</b>, <b>fin</b>, <b>qte_match</b>, <b>mode</b> (interval, daily, weekdays), <b>jours</b> (0=dimanche à 6=samedi). Les anciens fichiers restent acceptés.</p>
      <ImportExportButtons onImport={importFile} onExport={exportFile} canExport={limits.length > 0} />
    </Section>
  )
}
