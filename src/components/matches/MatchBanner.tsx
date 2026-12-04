import type { CompetitionData, Match } from '@/types'
import { participantFullName } from '@/lib/engine/labels'

/** Couleur du score : vert = gagnant, rouge = perdant (une fois le match validé). */
const tone = (done: boolean, me: number, other: number) =>
  !done ? 'bg-slate-600' : me > other ? 'bg-[#0b8a43]' : me < other ? 'bg-[#c00000]' : 'bg-slate-600'

/** Bandeau d'un match : score | participant A | VS | participant B | score. Utilisé par l'écran de présentation et l'impression. */
export default function MatchBanner({ competitionData, match }: { competitionData: CompetitionData; match: Match }) {
  return (
    <div className="print-exact flex items-stretch overflow-hidden rounded border-2 border-navy text-[clamp(22px,2.6vw,40px)] font-semibold shadow-xl">
      <span className={`min-w-[150px] p-4 text-center tabular-nums text-white ${tone(match.isDone, match.finalScoreA, match.finalScoreB)}`}>{match.finalScoreA.toFixed(2)}</span>
      <span className="flex-1 border-b-[5px] border-gold bg-sand px-6 py-4 text-right">{participantFullName(competitionData, match.participantAId)}</span>
      <span className="bg-navy px-6 py-4 italic text-white">VS</span>
      <span className="flex-1 border-b-[5px] border-navy bg-sky px-6 py-4 text-left">{participantFullName(competitionData, match.participantBId)}</span>
      <span className={`min-w-[150px] p-4 text-center tabular-nums text-white ${tone(match.isDone, match.finalScoreB, match.finalScoreA)}`}>{match.finalScoreB.toFixed(2)}</span>
    </div>
  )
}
