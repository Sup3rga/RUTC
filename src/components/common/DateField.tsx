import { DatePicker } from '@heroui/react'
import { parseDate } from '@internationalized/date'
import { formatDate } from '@/lib/dates'

interface Props {
  label: string
  value: string // AAAA-MM-JJ ou ''
  onChange: (iso: string) => void
  min?: string
  max?: string
  isDateUnavailable?: (iso: string) => boolean
  isDisabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
  showFormatted?: boolean // affiche « 12 décembre 2026 » sous le champ
}

/** Sélecteur de date (calendrier). La date lisible s'affiche au format « 12 décembre 2026 ». */
export default function DateField({ label, value, onChange, min, max, isDateUnavailable, isDisabled, size, className, showFormatted = true }: Props) {
  return (
    <DatePicker
      label={label}
      size={size}
      variant="bordered"
      className={className}
      granularity="day"
      showMonthAndYearPickers
      isDisabled={isDisabled}
      value={(value ? parseDate(value) : null) as any}
      onChange={(v: any) => onChange(v ? v.toString() : '')}
      minValue={(min ? parseDate(min) : undefined) as any}
      maxValue={(max ? parseDate(max) : undefined) as any}
      isDateUnavailable={isDateUnavailable ? (d: any) => isDateUnavailable(d.toString()) : undefined}
      description={showFormatted && value ? formatDate(value) : undefined}
    />
  )
}
