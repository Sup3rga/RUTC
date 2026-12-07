import { Card, CardBody } from '@heroui/react'
import type { CompetitionData, Participant } from '@/types'
import { participantFullName, stageDescription, stepLabel } from '@/lib/engine/labels'
import { poolStandings } from '@/lib/engine/standings'

interface Props { competitionData: CompetitionData; groupKey: string; members: Participant[] }

const GRID = 'grid grid-cols-[2.25rem_1fr_2rem_2rem_2rem_2rem_3.75rem] items-stretch'

/** Classement d'un pool : numéro bleu pour le premier (dès qu'un match est joué), orange pour les autres. */
function PoolTable({ data, stage, ids }: { data: CompetitionData; stage: string; ids: string[] }) {
  const rows = poolStandings(data, stage, ids)
  const started = rows.some((r) => r.played > 0)
  const qualified = data.winners[stage]

  return (
    <div className="print-exact w-full min-w-[330px] max-w-[460px] flex-1 overflow-hidden rounded-md text-white">
      <div className={`${GRID} bg-gradient-to-r from-[#785808] to-[#503400] py-2 text-[11px]`}>
        <span className="col-span-2 px-3 text-xs font-bold uppercase tracking-wide">
          {stepLabel(stage)}
          {ids.length < 2 && !started && <span className="ml-2 rounded bg-orange-500 px-1.5 py-0.5 text-[10px]">1 membre : incomplet</span>}
        </span>
        {['J', 'V', 'N', 'D'].map((h) => <span key={h} className="text-center font-semibold text-white/80">{h}</span>)}
        <span className="text-center font-bold text-cyan-300">PTS</span>
      </div>
      {rows.map((r, i) => {
        const participant = data.participants.find((p) => p.id === r.participantId)
        const badge = !started ? 'bg-slate-500/30 text-white' : i === 0 ? 'bg-cyan-400/20 text-white' : 'bg-orange-500/40 text-white'
        return (
          <div key={r.participantId} className={`${GRID} border-t border-white/10 bg-[#845407] text-sm`}>
            <span className={`grid place-items-center py-2.5 text-xs font-bold ${badge}`}>{i + 1}</span>
            <span className="min-w-0 px-3 py-2.5 font-semibold">
              <span className="uppercase">{participantFullName(data, r.participantId)}</span>
              {participant?.className && <span className="ml-1 text-[11px] font-normal text-white/70">({participant.className})</span>}
              {qualified === r.participantId && <span className="ml-2 text-[11px] font-bold text-cyan-300">▲ qualifié</span>}
            </span>
            {[r.played, r.wins, r.draws, r.losses].map((n, k) => <span key={k} className="grid place-items-center text-white/90">{n}</span>)}
            <span className="grid place-items-center font-bold tabular-nums">{r.points.toFixed(2)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Organigramme d'un groupe : pools (tournoi) ou échelle (montée). */
export default function GroupCard({ competitionData, groupKey, members }: Props) {
  const isTournament = competitionData.competition.mode === 'tournoi'
  const winner = competitionData.winners[groupKey + '|L']
  const box = 'min-w-[190px] rounded-lg border border-divider border-t-[3px] border-t-gold bg-amber-50 px-4 py-3 text-sm'
  const pools = competitionData.pools[groupKey] || []
  const winnersStage = groupKey + '|w'
  const winnersPoolIds = pools.map((_, i) => competitionData.winners[`${groupKey}|p${i}`]).filter(Boolean)

  return (
    <Card shadow="none" className="mb-3 break-inside-avoid shadow-md print:shadow-none">
      <CardBody className="gap-3 p-5">
        <h3 className="font-semibold">
          {stageDescription(competitionData, groupKey + '|L').replace(' · Qualifié', '')}
          {winner && <span className="ml-3 font-semibold text-success-600">Qualifié : {participantFullName(competitionData, winner)}</span>}
        </h3>
        <div className="flex flex-wrap gap-4">
          {isTournament
            ? (
              <>
                {pools.map((pool, i) => <PoolTable key={i} data={competitionData} stage={`${groupKey}|p${i}`} ids={pool} />)}
                {competitionData.completedStages[winnersStage] && <PoolTable data={competitionData} stage={winnersStage} ids={winnersPoolIds} />}
              </>
            )
            : [...members].reverse().map((p, i) => (
              <div key={p.id} className={box}><small className="text-default-500">Match {i}</small><br />{p.firstName} {p.lastName} <small className="text-default-500">({p.level})</small></div>
            ))}
        </div>
      </CardBody>
    </Card>
  )
}
