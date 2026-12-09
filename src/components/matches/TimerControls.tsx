import { Button } from '@heroui/react'
import { MonitorPlay, Pause, Play, RotateCcw, X } from 'lucide-react'
import { liveMatchStore } from '@/lib/store'
import { useTick } from '@/hooks/useTick'
import { startMatchTimer } from '@/lib/matchTimer'

const formatTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

interface Props { matchId: string; part1DurationSeconds: number; part2DurationSeconds: number; disabled: boolean }

/**
 * Diffusion sur l'écran de présentation + minuteurs.
 * L'état du minuteur est stocké dans le magasin « live » lu par la fenêtre de présentation.
 */
export default function TimerControls({ matchId, part1DurationSeconds, part2DurationSeconds, disabled }: Props) {
  useTick()
  const timer = liveMatchStore.use().matchTimers[matchId]
  const change = (fn: (timerState: any) => void) =>
    liveMatchStore.set((live) => { fn(live.matchTimers[matchId] || (live.matchTimers[matchId] = { part: 1, isRunning: false, endTime: 0, remainingSeconds: part1DurationSeconds })) })
  const remaining = timer ? (timer.isRunning ? Math.max(0, (timer.endTime - Date.now()) / 1000) : timer.remainingSeconds) : 0

  if (!timer) {
    return <Button variant="bordered" isDisabled={disabled} startContent={<MonitorPlay size={16} />} onPress={() => change(() => {})}>Diffuser</Button>
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <b className="min-w-24 text-xl tabular-nums">P{timer.part} {formatTime(remaining)}</b>
      {timer.prepUntil && <span className="font-semibold text-warning-600">Départ dans {Math.max(0, Math.ceil((timer.prepUntil - Date.now()) / 1000))}…</span>}
      <Button isIconOnly size="sm" color="primary" aria-label="Démarrer" isDisabled={disabled}
        onPress={() => { startMatchTimer(matchId, timer.part === 2 ? part2DurationSeconds : part1DurationSeconds) }}><Play size={16} /></Button>
      <Button isIconOnly size="sm" variant="bordered" aria-label="Pause" isDisabled={disabled}
        onPress={() => change((x) => { delete x.prepUntil; if (x.isRunning) { x.remainingSeconds = Math.max(0, (x.endTime - Date.now()) / 1000); x.isRunning = false } })}><Pause size={16} /></Button>
      <Button size="sm" variant="bordered" isDisabled={disabled} onPress={() => change((x) => { delete x.prepUntil; x.part = 2; x.isRunning = false; x.remainingSeconds = part2DurationSeconds })}>Partie 2</Button>
      <Button isIconOnly size="sm" variant="bordered" aria-label="Réinitialiser" isDisabled={disabled}
        onPress={() => change((x) => { delete x.prepUntil; x.part = 1; x.isRunning = false; x.remainingSeconds = part1DurationSeconds })}><RotateCcw size={16} /></Button>
      <Button size="sm" color="danger" variant="flat" startContent={<X size={14} />} onPress={() => liveMatchStore.set((live) => { delete live.matchTimers[matchId] })}>Retirer de l’écran</Button>
    </div>
  )
}
