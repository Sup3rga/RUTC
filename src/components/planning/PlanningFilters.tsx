import { formatMonth } from '@/lib/dates'
import DateField from '@/components/common/DateField'
import SimpleSelect from '@/components/common/SimpleSelect'

export type FilterMode = 'all' | 'day' | 'month'

interface Props {
  mode: FilterMode
  onMode: (m: FilterMode) => void
  day: string
  onDay: (iso: string) => void
  month: string
  onMonth: (ym: string) => void
  months: string[] // mois (AAAA-MM) contenant des matchs
}

/** Voir tous les matchs, ceux d'un jour ou ceux d'un mois. */
export default function PlanningFilters({ mode, onMode, day, onDay, month, onMonth, months }: Props) {
  return (
    <div className="no-print mb-4 flex flex-wrap items-start gap-3">
      <SimpleSelect className="w-56" label="Afficher" value={mode} onChange={(v) => onMode(v as FilterMode)}
        options={[{ value: 'all', label: 'Tous les matchs' }, { value: 'day', label: 'Par jour' }, { value: 'month', label: 'Par mois' }]} />
      {mode === 'day' && <DateField className="w-60" label="Jour" value={day} onChange={onDay} />}
      {mode === 'month' && (
        <SimpleSelect className="w-60" label="Mois" value={month} onChange={onMonth}
          options={months.length ? months.map((m) => ({ value: m, label: formatMonth(m) })) : [{ value: '', label: 'Aucun match planifié' }]} />
      )}
    </div>
  )
}
