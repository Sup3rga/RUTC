import type { CompetitionData, Match } from '@/types'
import { participantFullName } from '@/lib/engine/labels'

const tone = (done: boolean, me: number, other: number) =>
  !done ? 'bg-slate-500' : me > other ? 'bg-[#13a765]' : me < other ? 'bg-[#b20d20]' : 'bg-slate-500'

interface Props {
  competitionData: CompetitionData
  match: Match
  variant?: 'poster' | 'result'
  time?: string
  timer?: string
}

/** Présentation graphique commune aux affiches de matchs et aux résultats. */
export default function MatchBanner({ competitionData, match, variant = 'result', time = match.scheduledTime || '11:40', timer }: Props) {
  const nameA = participantFullName(competitionData, match.participantAId)
  const nameB = participantFullName(competitionData, match.participantBId)

  if (variant === 'poster') {
    const [hours = '11', minutes = '40'] = time.split(':')
    const hour = Number(hours)
    const clock = hour > 12 ? `${hours}h${minutes}` : `${String(hour || 12).padStart(2, '0')}h${minutes} ${hour >= 12 ? 'PM' : 'AM'}`
    const date = match.scheduledDay ? new Date(`${match.scheduledDay}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : ''
    return (
      <div className="print-exact relative flex min-h-[112px] items-stretch overflow-hidden rounded-2xl bg-white text-[#101010] shadow-[0_9px_18px_rgba(0,0,0,.25)]">
        <div className="flex min-w-0 flex-1 items-center justify-around gap-3 px-4 py-4 sm:px-8">
          <div className="flex-1 text-center font-[Impact,'Arial_Narrow',sans-serif] text-[clamp(18px,2.5vw,34px)] leading-tight">{nameA}</div>
          <div className="shrink-0 bg-gradient-to-b from-slate-300 to-slate-700 bg-clip-text px-1 text-3xl font-black italic text-transparent">VS</div>
          <div className="flex-1 text-center font-[Impact,'Arial_Narrow',sans-serif] text-[clamp(18px,2.5vw,34px)] leading-tight">{nameB}</div>
        </div>
        <div className="print-exact flex w-[31%] min-w-[145px] flex-col justify-center bg-[#850013] px-3 py-3 text-right text-white [clip-path:polygon(17%_0,100%_0,100%_100%,0_100%)] sm:px-6">
          <span className="text-xs uppercase tracking-wide sm:text-base">{date}</span>
          <strong className="text-2xl font-extrabold sm:text-4xl">{clock}</strong>
        </div>
      </div>
    )
  }

  return (
    <div className="print-exact relative flex min-h-[82px] items-stretch overflow-hidden rounded-xl bg-white text-[#111] shadow-[0_8px_16px_rgba(0,0,0,.2)]">
      <div className={`flex min-w-[92px] items-center justify-center px-3 text-xl font-extrabold tabular-nums text-white sm:min-w-[116px] sm:text-2xl ${tone(match.isDone, match.finalScoreA, match.finalScoreB)}`}>{match.finalScoreA.toFixed(2)}</div>
      <div className="flex flex-1 items-center justify-end border-b-[5px] border-[#c49b21] px-3 py-4 text-right font-[Impact,'Arial_Narrow',sans-serif] text-[clamp(15px,1.8vw,25px)] leading-tight sm:px-5">{nameA}</div>
      <div className="flex w-14 shrink-0 flex-col items-center justify-center bg-[#dedede] sm:w-20">
        {timer && <span className="mb-1 rounded bg-[#850013] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white sm:px-2 sm:text-xs">{timer}</span>}
        <span className="text-lg font-black italic text-white drop-shadow sm:text-2xl">VS</span>
      </div>
      <div className="flex flex-1 items-center justify-start border-b-[5px] border-[#182c48] px-3 py-4 text-left font-[Impact,'Arial_Narrow',sans-serif] text-[clamp(15px,1.8vw,25px)] leading-tight sm:px-5">{nameB}</div>
      <div className={`flex min-w-[92px] items-center justify-center px-3 text-xl font-extrabold tabular-nums text-white sm:min-w-[116px] sm:text-2xl ${tone(match.isDone, match.finalScoreB, match.finalScoreA)}`}>{match.finalScoreB.toFixed(2)}</div>
    </div>
  )
}
