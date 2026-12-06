import { useState } from 'react'
import { Button, Chip } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { formatDate } from '@/lib/dates'
import Section from '@/components/common/Section'
import DateField from '@/components/common/DateField'
import ImportExportButtons from '@/components/common/ImportExportButtons'
import { exportOffPeriods, readOffPeriods } from '@/lib/periods'

/** Périodes d'inactivité : aucun match n'est planifié ces jours-là. Dates affichées « 12 décembre 2026 ». */
export default function OffPeriods({ competitionData }: { competitionData: CompetitionData }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const add = () => {
    if (!from || !to) return alert('Choisissez une date de début et une date de fin.')
    if (to < from) return alert('La date de fin doit être après la date de début.')
    updateActiveCompetition((data) => { data.competition.inactivePeriods.push({ startDate: from, endDate: to }); data.competition.inactivePeriods.sort((a, b) => a.startDate.localeCompare(b.startDate)) })
    setFrom(''); setTo('')
  }

  const importFile = async (file: File) => {
    try {
      const report = await readOffPeriods(file)
      if (report.accepted.length) {
        updateActiveCompetition((data) => {
          const known = new Set(data.competition.inactivePeriods.map((p) => `${p.startDate}|${p.endDate}`))
          for (const p of report.accepted) if (!known.has(`${p.startDate}|${p.endDate}`)) data.competition.inactivePeriods.push(p)
          data.competition.inactivePeriods.sort((a, b) => a.startDate.localeCompare(b.startDate))
        })
      }
      alert(`${report.accepted.length} période(s) importée(s), ${report.rejected.length} ligne(s) ignorée(s).` + (report.rejected.length ? `\n\n${report.rejected.slice(0, 10).join('\n')}` : ''))
    } catch (e) { alert(`Fichier illisible : ${e instanceof Error ? e.message : e}`) }
  }
  const exportFile = async () => {
    try {
      const path = await exportOffPeriods(competitionData.competition.inactivePeriods, competitionData.competition.name)
      if (path) alert(`Périodes exportées dans ${path}`)
    } catch (e) { alert(`Export impossible : ${e instanceof Error ? e.message : e}`) }
  }

  return (
    <Section title="Périodes d’inactivité">
      <div className="flex flex-wrap gap-2">
        {competitionData.competition.inactivePeriods.length === 0 && <span className="text-default-500">Aucune période d’inactivité.</span>}
        {competitionData.competition.inactivePeriods.map((period, i) => (
          <Chip key={i} variant="flat" onClose={() => updateActiveCompetition((data) => { data.competition.inactivePeriods.splice(i, 1) })}>
            {formatDate(period.startDate)} → {formatDate(period.endDate)}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <DateField className="w-60" label="Du" value={from} onChange={setFrom} />
        <DateField className="w-60" label="Au" value={to} min={from || undefined} onChange={setTo} />
        <Button color="primary" className="mt-2" onPress={add}>Ajouter la période</Button>
      </div>
      <p className="text-sm text-default-500">Import / export Excel ou CSV : colonnes <b>debut</b>, <b>fin</b> (AAAA-MM-JJ ou JJ/MM/AAAA).</p>
      <ImportExportButtons onImport={importFile} onExport={exportFile} canExport={competitionData.competition.inactivePeriods.length > 0} />
    </Section>
  )
}
