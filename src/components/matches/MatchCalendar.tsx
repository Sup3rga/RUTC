import { Calendar } from '@heroui/react'
import { parseDate } from '@internationalized/date'

interface Props { value: string; onChange: (iso: string) => void; countOnDay: number }

/** Calendrier : choisir le jour dont on veut gérer les matchs. */
export default function MatchCalendar({ value, onChange, countOnDay }: Props) {
  return (
    <div className="grid gap-2">
      <Calendar aria-label="Calendrier des matchs" showMonthAndYearPickers value={parseDate(value) as any} onChange={(v: any) => onChange(v.toString())} />
      <small className="text-center text-default-500">{countOnDay} match(s) ce jour</small>
    </div>
  )
}
