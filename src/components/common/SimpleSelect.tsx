import { Select, SelectItem } from '@heroui/react'

export interface Option { value: string; label: string }

interface Props {
  label: string
  value: string
  options: Option[]
  onChange: (value: string) => void
  className?: string
  isDisabled?: boolean
}

/** Liste déroulante simple (valeur vide autorisée). */
export default function SimpleSelect({ label, value, options, onChange, className, isDisabled }: Props) {
  return (
    <Select
      label={label}
      variant="bordered"
      className={className}
      isDisabled={isDisabled}
      disallowEmptySelection
      selectedKeys={[value || '_']}
      onSelectionChange={(keys) => {
        const k = Array.from(keys)[0]
        if (k !== undefined) onChange(k === '_' ? '' : String(k))
      }}
    >
      {options.map((o) => (
        <SelectItem key={o.value || '_'}>{o.label}</SelectItem>
      ))}
    </Select>
  )
}
