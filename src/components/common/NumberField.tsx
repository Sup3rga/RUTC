import { Input } from '@heroui/react'

interface Props {
  value: number | null
  onChange: (n: number | null) => void
  label?: string
  ariaLabel?: string
  isDisabled?: boolean
  className?: string
  step?: number
  min?: number
}

/** Champ numérique ; vide = null. */
export default function NumberField({ value, onChange, label, ariaLabel, isDisabled, className, step = 0.01, min }: Props) {
  return (
    <Input
      type="number"
      size="sm"
      variant="bordered"
      label={label}
      aria-label={ariaLabel || label || 'Nombre'}
      className={className}
      isDisabled={isDisabled}
      step={step}
      min={min}
      value={value == null ? '' : String(value)}
      onValueChange={(v) => onChange(v === '' ? null : Number(v))}
    />
  )
}
