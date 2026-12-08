import { useEffect, useRef, useState } from 'react'
import { Input } from '@heroui/react'

interface Props {
  label: string
  value: number | null
  isDisabled: boolean
  /** Appelée avec la valeur saisie (null = champ vidé). */
  onCommit: (value: number | null) => void
}

const show = (v: number | null) => (v == null ? '' : String(v))

/** Champ de score : envoi après 350 ms sans frappe (ou en quittant le champ) ; la saisie en cours n'est jamais écrasée. */
export default function ScoreField({ label, value, isDisabled, onCommit }: Props) {
  const [text, setText] = useState(show(value))
  const [invalid, setInvalid] = useState(false)
  const focused = useRef(false)
  const dirty = useRef(false)
  const sent = useRef<{ value: number | null; at: number } | null>(null)
  const latest = useRef(value)
  const debounce = useRef<ReturnType<typeof setTimeout>>()
  latest.current = value

  // Synchronise depuis le bureau, sauf pendant la frappe ou tant que la valeur envoyée n'est pas confirmée (4 s max).
  useEffect(() => {
    if (focused.current) return
    if (sent.current) {
      if (sent.current.value === value) sent.current = null
      else {
        const wait = 4000 - (Date.now() - sent.current.at)
        if (wait > 0) {
          const timer = setTimeout(() => { sent.current = null; if (!focused.current) setText(show(latest.current)) }, wait)
          return () => clearTimeout(timer)
        }
        sent.current = null
      }
    }
    setText(show(value))
  }, [value])

  const commit = (raw: string) => {
    const clean = raw.trim().replace(',', '.')
    const parsed = clean === '' ? null : Number(clean)
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) { setInvalid(true); return }
    setInvalid(false)
    sent.current = { value: parsed, at: Date.now() }
    onCommit(parsed)
  }

  return (
    <Input
      label={label} size="lg" variant="bordered" inputMode="decimal" autoComplete="off"
      classNames={{ input: 'text-center text-xl tabular-nums' }}
      value={text} isDisabled={isDisabled} isInvalid={invalid}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; clearTimeout(debounce.current); if (dirty.current) { dirty.current = false; commit(text) } }}
      onValueChange={(v) => { setText(v); dirty.current = true; clearTimeout(debounce.current); debounce.current = setTimeout(() => { dirty.current = false; commit(v) }, 350) }}
    />
  )
}
