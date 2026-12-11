import { Button } from '@heroui/react'
import { Home, Trophy, CheckCircle } from 'lucide-react'
import type { Match } from '@/types'
import { competitionStore } from '@/lib/store'

interface MatchWinnerCelebrationProps {
  match: Match
  competitionData: import('@/types').CompetitionData
  onClose: () => void
}

export default function MatchWinnerCelebration({ match, competitionData, onClose }: MatchWinnerCelebrationProps) {
  const participantA = competitionData.participants.find((p) => p.id === match.participantAId)
  const participantB = competitionData.participants.find((p) => p.id === match.participantBId)

  // Déterminer le gagnant
  const isDraw = match.finalScoreA === match.finalScoreB
  const winner = isDraw ? null : (match.finalScoreA > match.finalScoreB ? participantA : participantB)
  const winnerName = winner
    ? `${winner.lastName} ${winner.firstName}`
    : match.friendlyNameA && match.friendlyNameB
    ? (match.finalScoreA > match.finalScoreB ? match.friendlyNameA : match.friendlyNameB)
    : null

  // Vérifier si c'est un match amical
  const isFriendly = match.stage === 'friendly'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-content1 rounded-2xl shadow-2xl max-w-md w-full p-8 text-center">
        <div className="mb-6">
          <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-primary/10 mb-4">
            <Trophy size={48} className="text-primary" />
          </div>
          <h2 className="text-3xl font-bold text-foreground">
            {isFriendly ? 'Match amical terminé' : 'Match terminé'}
          </h2>
        </div>

        {isDraw ? (
          <div className="mb-6">
            <CheckCircle size={48} className="mx-auto text-warning mb-3" />
            <p className="text-xl font-semibold text-foreground">Égalité !</p>
            <p className="text-default-600 mt-1">
              {participantA ? `${participantA.lastName} ${participantA.firstName}` : match.friendlyNameA || 'Joueur A'} et
              {participantB ? `${participantB.lastName} ${participantB.firstName}` : match.friendlyNameB || 'Joueur B'}
              ont terminé à égalité.
            </p>
          </div>
        ) : winner ? (
          <div className="mb-6">
            <p className="text-lg text-default-600 mb-2">Félicitations à</p>
            <p className="text-3xl font-bold text-primary">{winnerName}</p>
            <p className="text-default-600 mt-1">pour avoir remporté le match !</p>
            <p className="text-sm text-default-500 mt-2">
              Score final : {match.finalScoreA} - {match.finalScoreB}
            </p>
          </div>
        ) : (
          <div className="mb-6">
            <p className="text-lg text-default-600">Le match s'est terminé.</p>
            <p className="text-sm text-default-500 mt-2">
              Score final : {match.finalScoreA} - {match.finalScoreB}
            </p>
          </div>
        )}

        <div className="flex gap-3 justify-center">
          <Button
            color="primary"
            size="lg"
            onPress={onClose}
            startContent={<Home size={18} />}
            className="flex-1"
          >
            Retour à l'accueil
          </Button>
        </div>
      </div>
    </div>
  )
}