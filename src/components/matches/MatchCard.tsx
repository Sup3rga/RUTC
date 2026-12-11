import { Button, Card, CardBody, Chip } from '@heroui/react'
import { Lock, RotateCcw, Smartphone, Trash2 } from 'lucide-react'
import SeatStatus from '@/components/matches/SeatStatus'
import type { CompetitionData, Match } from '@/types'
import { liveMatchStore, updateActiveCompetition } from '@/lib/store'
import { forceReleaseLock, useRemoteLock } from '@/lib/remoteLocks'
import { stopAllSounds } from '@/lib/sound'
import { askConfirm } from '@/components/common/ConfirmHost'
import { formatDate, currentDate } from '@/lib/dates'
import { replayBlockedReason, replayMatch, validateMatch } from '@/lib/engine/validate'
import { findParticipantRule } from '@/lib/engine/groups'
import { findAnyMatch, friendlyOptionsOf } from '@/lib/engine/friendly'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { calculateMatchScores } from '@/lib/engine/scoring'
import ScoreRow from './ScoreRow'
import TimerControls from './TimerControls'

/** Un match : saisie des scores, diffusion, validation. */
export default function MatchCard({ competitionData, match }: { competitionData: CompetitionData; match: Match }) {
  const participantA = competitionData.participants.find((p) => p.id === match.participantAId)
  const friendlyRule = friendlyOptionsOf(competitionData)
  const rule = match.friendly ? friendlyRule : participantA ? findParticipantRule(competitionData, participantA) : undefined

  // Règle : aucune action sur un match non planifié ou dont le jour est dans le futur.
  const locked = !match.scheduledDay || match.scheduledDay > currentDate()
  // Verrou : un téléphone saisit ce match -> le bureau est en lecture seule tant qu'il ne reprend pas la main.
  const remoteLock = useRemoteLock(match.id)
  const disabled = locked || match.isDone || !!remoteLock

  const edit = (fn: (currentMatch: Match) => void) =>
    updateActiveCompetition((data) => {
      const target = findAnyMatch(data, match.id)!
      fn(target)
      calculateMatchScores(target)
    })

  /** Valider = arrêter le minuteur de ce match (il reste à l'écran avec le résultat) et couper le son. */
  const stopTimerAndSound = () => {
    liveMatchStore.set((live) => {
      const timer = live.matchTimers[match.id]
      if (timer?.isRunning) { timer.remainingSeconds = Math.max(0, (timer.endTime - Date.now()) / 1000); timer.isRunning = false }
    })
    stopAllSounds()
  }

  const validate = () => {
    stopTimerAndSound()
    return updateActiveCompetition((data) => { validateMatch(data, match.id) })
  }

  // Rejouer : seulement tant que la date du match n'est pas passée (aujourd'hui compris).
  const canOfferReplay = match.isDone && !!match.scheduledDay && match.scheduledDay >= currentDate()
  const replay = async () => {
    const reason = replayBlockedReason(competitionData, match)
    if (reason) { await askConfirm({ title: 'Rejouer impossible', message: reason, confirmLabel: 'OK', cancelLabel: 'Fermer' }); return }
    const ok = await askConfirm({
      title: 'Rejouer ce match ?',
      message: 'Le match redevient « à jouer » : les scores saisis sont conservés et modifiables, les bonus attribués sont retirés. Les étapes suivantes déjà générées (non jouées) seront supprimées puis recréées à la prochaine validation, et devront être replanifiées.',
      confirmLabel: 'Rejouer le match', danger: true,
    })
    if (!ok) return
    // Le minuteur repart de zéro sur l'écran de présentation.
    liveMatchStore.set((live) => { delete live.matchTimers[match.id] })
    stopAllSounds()
    updateActiveCompetition((data) => { replayMatch(data, match.id) })
  }

  const removeFriendly = async () => {
    const ok = await askConfirm({ title: 'Supprimer ce match amical ?', message: 'Le match et les scores saisis seront supprimés.', confirmLabel: 'Supprimer', danger: true })
    if (!ok) return
    liveMatchStore.set((live) => { delete live.matchTimers[match.id] })
    stopAllSounds()
    updateActiveCompetition((data) => { data.friendlyMatches = (data.friendlyMatches || []).filter((m) => m.id !== match.id) })
  }

  const takeOver = async () => {
    const ok = await askConfirm({
      title: 'Reprendre la main ?',
      message: `« ${remoteLock?.name} » ne pourra plus modifier ce match. Les scores déjà saisis sont conservés.`,
      confirmLabel: 'Reprendre la main', danger: true,
    })
    if (ok) forceReleaseLock(match.id)
  }

  return (
    <Card shadow="sm" className={match.isDone ? 'bg-default-50' : ''}>
      <CardBody className="gap-3 p-5">
        <div className="flex items-center justify-between">
          <small className="text-default-500">{stageDescription(competitionData, match.stage)}{legLabel(competitionData, match)} · {formatDate(match.scheduledDay)}</small>
          <span className="flex items-center gap-2">
            {match.friendly && <Chip size="sm" color="secondary" variant="flat">Match amical</Chip>}
            {match.isDone && <Chip size="sm" color="success" variant="flat">Terminé</Chip>}
          </span>
          {locked && !match.isDone && (
            <Chip size="sm" color="warning" variant="flat" startContent={<Lock size={12} className="ml-1" />}>
              {match.scheduledDay ? 'Prévu plus tard' : 'Non planifié'}
            </Chip>
          )}
        </div>
        {remoteLock && !match.isDone && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-50 p-3 text-sm text-warning-700">
            <span className="flex items-center gap-2"><Smartphone size={16} />Saisie en cours sur « {remoteLock.name} »</span>
            <Button size="sm" color="warning" variant="flat" onPress={takeOver}>Reprendre la main</Button>
          </div>
        )}
        {!match.isDone && <label className="flex items-center gap-2 text-sm text-default-600">Heure prévue <input type="time" value={match.scheduledTime || '11:40'} onChange={(e) => updateActiveCompetition((data) => { const target = findAnyMatch(data, match.id); if (target) target.scheduledTime = e.target.value || '11:40' })} className="rounded-lg border border-default-300 bg-content1 px-3 py-1.5 text-foreground" /></label>}
        <ScoreRow competitionData={competitionData} match={match} side="A" disabled={disabled} factorDisabled={locked || match.isDone} onEdit={edit} />
        <ScoreRow competitionData={competitionData} match={match} side="B" disabled={disabled} factorDisabled={locked || match.isDone} onEdit={edit} />
        {!match.isDone && <SeatStatus matchId={match.id} />}
        <div className="flex flex-wrap items-center gap-3">
          <TimerControls matchId={match.id} part1DurationSeconds={rule?.part1DurationSeconds ?? 180} part2DurationSeconds={rule?.part2DurationSeconds ?? 120} disabled={disabled} />
          {!match.isDone && <Button color="primary" isDisabled={disabled} onPress={validate}>Valider le match</Button>}
          {match.friendly && !match.isDone && <Button color="danger" variant="flat" startContent={<Trash2 size={16} />} onPress={removeFriendly}>Supprimer</Button>}
          {canOfferReplay && <Button color="warning" variant="flat" startContent={<RotateCcw size={16} />} onPress={replay}>Rejouer le match</Button>}
        </div>
        {locked && !match.isDone && (
          <small className="text-warning-600">
            {match.scheduledDay ? `Ce match est prévu le ${formatDate(match.scheduledDay)} : aucune action possible avant cette date.` : 'Planifiez ce match avant de le jouer ou de le diffuser.'}
          </small>
        )}
      </CardBody>
    </Card>
  )
}
