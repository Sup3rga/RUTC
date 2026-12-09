import { Button, Chip } from '@heroui/react'
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react'
import type { Status } from '../api'
import { mmss, type TimerView } from '../timer'

export interface Message { kind: 'ok' | 'bad' | 'info'; text: string }
interface Props { st: Status; view: TimerView | null; seconds: number; checking: boolean; message: Message | null; onValidate: () => void }

/** Barre de 96 px sous Monkeytype : nom + compteur de séance | minuteur | Valider. */
export default function RunBar({ st, view, seconds, checking, message, onValidate }: Props) {
  const part = view?.part ?? 1
  const full = part === 1 ? st.p1Filled >= st.p1Total : st.p2Filled
  const session = st.sessionSeconds > 0 ? ` · test de ${st.sessionSeconds} s` : ''
  const counter = part === 1
    ? (full ? `Partie 1 : ${st.p1Total}/${st.p1Total} séances enregistrées` : `Séance ${st.p1Filled + 1} / ${st.p1Total}${session}`)
    : (st.p2Filled ? 'Partie 2 : score enregistré' : 'Partie 2 · votre test final')
  const paused = !!view && !view.running
  const low = !!view && view.running && seconds <= 10

  return (
    <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-4 overflow-hidden border-t-4 border-gold bg-navy px-5 text-white">
      <div className="flex min-w-0 flex-col gap-0.5">
        <strong className="truncate text-lg">{st.name}</strong>
        <span className="text-sm text-slate-300">{counter}</span>
        <span className={`flex min-h-5 items-center gap-1.5 text-sm ${message?.kind === 'ok' ? 'text-success-300' : message?.kind === 'bad' ? 'text-danger-300' : 'text-slate-300'}`}>
          {message && (message.kind === 'ok' ? <CheckCircle2 size={14} /> : message.kind === 'bad' ? <AlertCircle size={14} /> : <Loader2 size={14} className="animate-spin" />)}
          <span className="truncate">{message?.text}</span>
        </span>
      </div>

      <div className="flex flex-col items-center gap-1 leading-none">
        <Chip size="sm" variant="flat" classNames={{ base: 'bg-white/15', content: 'text-white' }}>{view ? `Partie ${part}${paused ? ' · en pause' : ''}` : 'Minuteur indisponible'}</Chip>
        <span className={`text-6xl font-extrabold tabular-nums tracking-wide ${low ? 'text-danger-300' : ''} ${paused ? 'opacity-55' : ''}`}>{view ? mmss(seconds) : '--:--'}</span>
      </div>

      <div className="flex justify-end">
        <Button color="secondary" size="lg" className="font-bold" isLoading={checking} isDisabled={checking || full} startContent={!checking && <Send size={18} />} onPress={onValidate}>Valider</Button>
      </div>
    </div>
  )
}
