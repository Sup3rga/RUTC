import { Button, Card, CardBody, Chip } from '@heroui/react'
import { Lock } from 'lucide-react'
import type { CompetitionData, Match } from '@/types'
import { liveMatchStore, updateActiveCompetition } from '@/lib/store'
import { stopAllSounds } from '@/lib/sound'
import { formatDate, currentDate } from '@/lib/dates'
import { progressCompetition } from '@/lib/engine/advance'
import { determineMatchWinner, isDraw } from '@/lib/engine/scoring'
import { findParticipantRule } from '@/lib/engine/groups'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { calculateMatchScores } from '@/lib/engine/scoring'
import ScoreRow from './ScoreRow'
import TimerControls from './TimerControls'

/** Un match : saisie des scores, diffusion, validation. */
export default function MatchCard({ competitionData, match }: { competitionData: CompetitionData; match: Match }) {
  const participantA = competitionData.participants.find((p) => p.id === match.participantAId)
  const rule = participantA ? findParticipantRule(competitionData, participantA) : undefined

  // Règle : aucune action sur un match non planifié ou dont le jour est dans le futur.
  const locked = !match.scheduledDay || match.scheduledDay > currentDate()
  const disabled = locked || match.isDone

  const edit = (fn: (currentMatch: Match) => void) =>
    updateActiveCompetition((data) => {
      const target = data.matches.find((k) => k.id === match.id)!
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
    return updateActiveCompetition((data) => {
      const target = data.matches.find((k) => k.id === match.id)!
      calculateMatchScores(target)
      target.isDone = true
      target.validatedAt = currentDate()

      // MCA 3 : bonus. Forfait : le forfaitaire n'a AUCUN bonus, son adversaire reçoit le bonus de victoire (3 par défaut).
      const bonus = data.competition.bonusPoints
      const give = (id: string, points: number) => {
        const participant = data.participants.find((p) => p.id === id)
        if (participant) participant.bonusPoints = (participant.bonusPoints || 0) + points
      }
      target.bonusPointsA = 0
      target.bonusPointsB = 0
      if (target.forfeitA && target.forfeitB) {
        // double forfait : personne ne gagne de bonus
      } else if (target.forfeitA || target.forfeitB) {
        if (target.forfeitA) target.bonusPointsB = bonus.pointsForVictory
        else target.bonusPointsA = bonus.pointsForVictory
      } else if (isDraw(target)) {
        // Match nul : chacun reçoit la moyenne arrondie des points de victoire et de défaite
        const drawPoints = Math.round((bonus.pointsForVictory + bonus.pointsForDefeat) / 2)
        target.bonusPointsA = drawPoints
        target.bonusPointsB = drawPoints
      } else {
        const winnerId = determineMatchWinner(data.participants, target)
        if (winnerId === target.participantAId) {
          target.bonusPointsA = bonus.pointsForVictory
          target.bonusPointsB = bonus.pointsForDefeat
        } else {
          target.bonusPointsB = bonus.pointsForVictory
          target.bonusPointsA = bonus.pointsForDefeat
        }
      }
      give(target.participantAId, target.bonusPointsA)
      give(target.participantBId, target.bonusPointsB)

      progressCompetition(data)
    })
  }

  return (
    <Card shadow="sm" className={match.isDone ? 'bg-default-50' : ''}>
      <CardBody className="gap-3 p-5">
        <div className="flex items-center justify-between">
          <small className="text-default-500">{stageDescription(competitionData, match.stage)}{legLabel(competitionData, match)} · {formatDate(match.scheduledDay)}</small>
          {match.isDone && <Chip size="sm" color="success" variant="flat">Terminé</Chip>}
          {locked && !match.isDone && (
            <Chip size="sm" color="warning" variant="flat" startContent={<Lock size={12} className="ml-1" />}>
              {match.scheduledDay ? 'Prévu plus tard' : 'Non planifié'}
            </Chip>
          )}
        </div>
        {!match.isDone && <label className="flex items-center gap-2 text-sm text-default-600">Heure prévue <input type="time" value={match.scheduledTime || '11:40'} onChange={(e) => updateActiveCompetition((data) => { const target = data.matches.find((k) => k.id === match.id); if (target) target.scheduledTime = e.target.value || '11:40' })} className="rounded-lg border border-default-300 bg-content1 px-3 py-1.5 text-foreground" /></label>}
        <ScoreRow competitionData={competitionData} match={match} side="A" disabled={disabled} onEdit={edit} />
        <ScoreRow competitionData={competitionData} match={match} side="B" disabled={disabled} onEdit={edit} />
        <div className="flex flex-wrap items-center gap-3">
          <TimerControls matchId={match.id} part1DurationSeconds={rule?.part1DurationSeconds ?? 180} part2DurationSeconds={rule?.part2DurationSeconds ?? 120} disabled={disabled} />
          {!match.isDone && <Button color="primary" isDisabled={disabled} onPress={validate}>Valider le match</Button>}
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
