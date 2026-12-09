import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Card, CardBody, Chip, Tab, Tabs } from '@heroui/react'
import { Check, Lock, MonitorPlay, MonitorX, Pause, Play, RotateCcw, TimerReset, VolumeX } from 'lucide-react'
import { askConfirm } from '@/components/common/ConfirmHost'
import type { RemoteMatch, RemoteSide, RemoteTimer } from '@/lib/remoteProtocol'
import MobileHeader from './MobileHeader'
import ScoreField from './ScoreField'
import { identity, token, type RemoteState } from './useRemote'
import { playEndSound, playTick, stopEndSound, unlockAudio } from './sound'

type Part = 1 | 2
type FabState = 'start' | 'resume' | 'pause' | 'stop' | 'again'

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const FAB: Record<FabState, { label: string; icon: ReactNode; color: 'primary' | 'secondary' | 'danger' | 'default' }> = {
  start: { label: 'Lancer', icon: <Play size={22} />, color: 'primary' },
  resume: { label: 'Reprendre', icon: <Play size={22} />, color: 'primary' },
  pause: { label: 'Pause', icon: <Pause size={22} />, color: 'secondary' },
  stop: { label: 'Stop', icon: <VolumeX size={22} />, color: 'danger' },
  again: { label: 'Relancer', icon: <RotateCcw size={22} />, color: 'default' },
}

interface Props {
  match: RemoteMatch
  remote: RemoteState
  onBack: () => void
  soundButton: ReactNode
}

/** Saisie d'un match : onglets Partie 1 / Partie 2, minuteur, verrou de saisie, validation. */
export default function MatchEntry({ match, remote, onBack, soundButton }: Props) {
  const { send, receivedAt, snapshot } = remote
  const [part, setPart] = useState<Part>(match.timer?.part === 2 ? 2 : 1)
  const [, redraw] = useState(0)
  const [override, setOverride] = useState<{ timer: RemoteTimer; at: number; base: number } | null>(null)

  /* ---------------- verrou : un seul appareil saisit ce match ---------------- */
  const mine = match.lock?.clientId === identity.clientId
  const other = !!match.lock && !mine
  const canEdit = match.playable && mine
  const wantLock = useRef(true)   // faux dès qu'un autre appareil (ou le bureau) a pris la main : on ne reprend pas de force
  const wasMine = useRef(false)
  const competitionId = useRef('')
  competitionId.current = snapshot?.competitionId || ''

  useEffect(() => {
    if (wasMine.current && !mine) wantLock.current = false
    wasMine.current = mine
  }, [mine])

  useEffect(() => {
    if (!match.playable) return
    if (other) { wantLock.current = false; return }
    if (!match.lock && wantLock.current) send({ type: 'lock', matchId: match.id }, 'lock')
  }, [match.lock?.clientId, match.playable]) // eslint-disable-line react-hooks/exhaustive-deps

  // Signe de vie toutes les 10 s : sans lui, le verrou expire après 30 s.
  useEffect(() => {
    if (!mine || !match.playable) return
    const id = setInterval(() => send({ type: 'lock', matchId: match.id }, 'lock'), 10_000)
    return () => clearInterval(id)
  }, [mine, match.playable, match.id, send])

  // Libération en quittant le match, ou en fermant la page.
  useEffect(() => {
    const release = () => {
      const body = JSON.stringify({ type: 'unlock', matchId: match.id, competitionId: competitionId.current, ...identity })
      navigator.sendBeacon?.('/api/command?t=' + encodeURIComponent(token), new Blob([body], { type: 'application/json' }))
    }
    window.addEventListener('pagehide', release)
    return () => { window.removeEventListener('pagehide', release); stopEndSound(); send({ type: 'unlock', matchId: match.id }) }
  }, [match.id, send])

  const takeLock = () => { wantLock.current = true; send({ type: 'lock', matchId: match.id }, 'lock') }

  /* ---------------- minuteur ---------------- */
  const usingOverride = !!override && override.base === receivedAt
  const timer = usingOverride ? override!.timer : match.timer
  const base = usingOverride ? override!.at : receivedAt
  const duration = part === 1 ? match.part1 : match.part2
  const shown = timer && timer.part === part ? timer : null
  const leftOf = (t: RemoteTimer) => (t.running ? t.left - (performance.now() - base) / 1000 : t.left)
  const left = shown ? leftOf(shown) : duration

  const watch = useRef({ armed: false, stopped: false, until: 0, lastTick: '' })
  const latest = useRef({ timer, base, mine })
  latest.current = { timer, base, mine }

  // Toutes les 200 ms : décompte à l'écran, bips des 10 dernières secondes, sonnerie de fin (seulement pour l'appareil qui saisit).
  useEffect(() => {
    const id = setInterval(() => {
      redraw((n) => n + 1)
      const { timer: t, base: b, mine: isMine } = latest.current
      const w = watch.current
      if (t?.running) {
        const remaining = t.left - (performance.now() - b) / 1000
        if (remaining > 0) {
          w.armed = true; w.stopped = false
          const sec = Math.ceil(remaining)
          if (isMine && sec <= 10 && w.lastTick !== `${t.part}:${sec}`) { w.lastTick = `${t.part}:${sec}`; playTick() }
        } else if (w.armed) {
          w.armed = false; w.until = Date.now() + 5000
          if (isMine) playEndSound()
        }
      } else w.armed = false
    }, 200)
    return () => clearInterval(id)
  }, [])

  const fabState = (): FabState => {
    if (!shown) return 'start'
    const remaining = leftOf(shown)
    if (shown.running && remaining > 0) return 'pause'
    if (shown.running) return !watch.current.stopped && Date.now() < watch.current.until ? 'stop' : 'again'
    if (remaining <= 0) return 'again'
    return remaining >= duration - 0.05 ? 'start' : 'resume'
  }
  const state = fabState()

  const onFab = async () => {
    unlockAudio()
    const w = watch.current
    const act = (action: 'start' | 'pause' | 'resume' | 'stopSound', extra?: { part: Part }) => send({ type: 'timer', matchId: match.id, action, ...extra })
    const now = performance.now()
    if (state === 'stop') { stopEndSound(); w.stopped = true; act('stopSound'); return }
    if (state === 'pause' && shown) { setOverride({ timer: { part: shown.part, running: false, left: Math.max(0, leftOf(shown)) }, at: now, base: receivedAt }); act('pause'); return }
    if (state === 'resume' && shown) { setOverride({ timer: { part: shown.part, running: true, left: shown.left }, at: now, base: receivedAt }); act('resume'); return }
    if (state === 'again' && !(await askConfirm({ title: 'Relancer la partie ?', message: `La partie ${part} repartira du début.`, confirmLabel: 'Relancer' }))) return
    const running = match.timer && match.timer.part !== part && (match.timer.running || match.timer.left < (match.timer.part === 1 ? match.part1 : match.part2) - 0.05)
    if (running && !(await askConfirm({ title: 'Remplacer le minuteur ?', message: `Le minuteur de la partie ${match.timer!.part} sera remplacé.`, confirmLabel: 'Continuer' }))) return
    stopEndSound(); w.stopped = true; w.lastTick = ''
    setOverride({ timer: { part, running: true, left: duration }, at: performance.now(), base: receivedAt })
    act('start', { part })
  }

  // Écran de présentation : le match y est affiché tant qu'un minuteur existe (même règle que le bureau).
  const onScreen = !!match.timer
  const toggleScreen = () => {
    unlockAudio()
    if (onScreen) { stopEndSound(); watch.current.stopped = true; setOverride(null); send({ type: 'timer', matchId: match.id, action: 'hide' }) }
    else send({ type: 'timer', matchId: match.id, action: 'show' })
  }
  const resetTimer = () => {
    stopEndSound(); watch.current.stopped = true; watch.current.lastTick = ''
    setOverride({ timer: { part, running: false, left: duration }, at: performance.now(), base: receivedAt })
    send({ type: 'timer', matchId: match.id, action: 'reset', part })
  }

  /* ---------------- scores ---------------- */
  // Valeurs envoyées mais pas encore revues dans un instantané : servent à vérifier l'exhaustivité au moment de valider.
  const entered = useRef<Record<string, { value: number | null; at: number }>>({})
  const fieldKey = (side: 'A' | 'B', field: 'p1' | 'p2', index?: number) => `${side}|${field}|${index ?? ''}`
  const valueOf = (side: 'A' | 'B', field: 'p1' | 'p2', index: number | undefined, fromBureau: number | null) => {
    const e = entered.current[fieldKey(side, field, index)]
    return e && Date.now() - e.at < 5000 ? e.value : fromBureau
  }
  const commit = (side: 'A' | 'B', field: 'p1' | 'p2', index: number | undefined, value: number | null) => {
    entered.current[fieldKey(side, field, index)] = { value, at: Date.now() }
    send({ type: 'setScore', matchId: match.id, side, field, index, value }, `${match.id}|${fieldKey(side, field, index)}`)
  }

  const validated = useRef(false)
  useEffect(() => { if (match.done && validated.current) onBack() }, [match.done]) // eslint-disable-line react-hooks/exhaustive-deps

  const validate = async () => {
    ;(document.activeElement as HTMLElement | null)?.blur?.() // envoie la dernière saisie
    const missing: string[] = []
    for (const [side, s] of [['A', match.a], ['B', match.b]] as const) {
      if (s.forfeit) continue
      if (![0, 1, 2].some((i) => valueOf(side, 'p1', i, s.p1[i]) !== null)) missing.push(`${s.name} : aucun score en partie 1`)
      if (valueOf(side, 'p2', undefined, s.p2) === null) missing.push(`${s.name} : pas de score en partie 2`)
    }
    const ok = await askConfirm(missing.length
      ? { title: 'Données incomplètes', message: `${missing.join('\n')}\n\nValider quand même ce match ?`, confirmLabel: 'Valider quand même', danger: true }
      : { title: 'Valider ce match ?', message: `${match.a.name} contre ${match.b.name}\n\nLe bureau pourra rejouer le match si besoin.`, confirmLabel: 'Valider' })
    if (!ok) return
    validated.current = true
    send({ type: 'validate', matchId: match.id })
  }

  /* ---------------- affichage ---------------- */
  let notice: ReactNode = null
  if (match.done) notice = <Chip color="success" variant="flat">Match terminé</Chip>
  else if (!match.playable) notice = <p className="text-sm text-warning-700">Ce match n’est pas jouable pour le moment.</p>
  else if (other) notice = (
    <div className="flex items-center gap-2 rounded-lg bg-warning-50 p-3 text-sm text-warning-700">
      <Lock size={16} className="shrink-0" />Saisie en cours sur « {match.lock!.name} » : lecture seule.
    </div>
  )
  else if (!mine && !wantLock.current) notice = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-50 p-3 text-sm text-warning-700">
      <span>Vous n’avez plus la main sur ce match.</span>
      <Button size="sm" color="primary" onPress={takeLock}>Saisir ce match</Button>
    </div>
  )

  const field = (side: 'A' | 'B', s: RemoteSide) => part === 1
    ? (
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <ScoreField key={i} label={`Score ${i + 1}`} value={s.p1[i]} isDisabled={!canEdit || s.forfeit} onCommit={(v) => commit(side, 'p1', i, v)} />
        ))}
      </div>
    )
    : <ScoreField label="Score" value={s.p2} isDisabled={!canEdit || s.forfeit} onCommit={(v) => commit(side, 'p2', undefined, v)} />

  const clockColor = shown?.running ? (left > 0 ? 'text-primary' : 'text-danger') : ''
  const caption = shown?.running && left <= 0 ? 'Temps écoulé' : shown && !shown.running && left > 0 && left < duration - 0.05 ? 'En pause' : `Durée ${clock(duration)}`

  return (
    <>
      <MobileHeader
        live={remote.live}
        title="Saisie du match"
        subtitle={`${match.time} · ${match.title}`}
        onBack={onBack}
        actions={<>{soundButton}<Button size="sm" color="secondary" startContent={<Check size={16} />} isDisabled={!canEdit} onPress={validate}>Valider</Button></>}
      >
        <div className="border-b border-divider bg-background px-3 py-2">
          <Tabs fullWidth aria-label="Parties du match" selectedKey={String(part)} onSelectionChange={(key) => setPart(Number(key) as Part)}>
            <Tab key="1" title="Partie 1" />
            <Tab key="2" title="Partie 2" />
          </Tabs>
        </div>
      </MobileHeader>

      <main className="mx-auto grid max-w-[720px] gap-3 p-3 pb-72">
        {remote.error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{remote.error}</p>}
        {notice}
        <Card shadow="sm">
          <CardBody className="items-center gap-1 p-5">
            <small className="text-default-500">Partie {part}</small>
            <div className={`text-6xl font-semibold tabular-nums ${clockColor}`}>{clock(left)}</div>
            <small className="text-default-500">{caption}</small>
          </CardBody>
        </Card>
        <Card shadow="sm">
          <CardBody className="gap-5 p-4">
            {([['A', match.a], ['B', match.b]] as const).map(([side, s]) => (
              <div key={side} className="grid gap-2">
                <div className="flex items-center gap-2 font-medium">{s.name}{s.forfeit && <Chip size="sm" color="danger" variant="flat">forfait</Chip>}</div>
                {field(side, s)}
              </div>
            ))}
          </CardBody>
        </Card>
      </main>

      {canEdit && (
        <div className="fixed right-4 z-30 flex flex-col items-end gap-3 bottom-[calc(1rem+env(safe-area-inset-bottom))]">
          <Button
            size="lg" radius="full" color={onScreen ? 'danger' : 'secondary'} variant={onScreen ? 'flat' : 'solid'}
            startContent={onScreen ? <MonitorX size={20} /> : <MonitorPlay size={20} />} onPress={toggleScreen}
            className="h-12 bg-background px-5 font-semibold shadow-lg"
          >
            {onScreen ? 'Retirer de l’écran' : 'Afficher à l’écran'}
          </Button>
          <Button
            size="lg" radius="full" variant="flat" isDisabled={!onScreen} startContent={<TimerReset size={20} />} onPress={resetTimer}
            className="h-12 bg-background px-5 font-semibold shadow-lg"
          >
            Réinitialiser
          </Button>
          <Button
            size="lg" radius="full" color={FAB[state].color} startContent={FAB[state].icon} onPress={onFab}
            className={`h-16 px-6 text-base font-semibold shadow-lg ${state === 'stop' ? 'animate-pulse' : ''}`}
          >
            {FAB[state].label}
          </Button>
        </div>
      )}
    </>
  )
}
