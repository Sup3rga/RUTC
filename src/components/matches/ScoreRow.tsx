import { Chip } from '@heroui/react'
import type { CompetitionData, Match } from '@/types'
import { participantFullName } from '@/lib/engine/labels'
import NumberField from '@/components/common/NumberField'

interface Props {
  competitionData: CompetitionData
  match: Match
  side: 'A' | 'B'
  disabled: boolean
  /** Le facteur n'est modifiable que sur le bureau : il reste éditable même si un téléphone détient le verrou. */
  factorDisabled?: boolean
  onEdit: (fn: (currentMatch: Match) => void) => void
}

/** Ligne de saisie d'un participant : 3 scores partie 1, 1 score partie 2, facteur propre à ce match. */
export default function ScoreRow({ competitionData, match, side, disabled, factorDisabled = disabled, onEdit }: Props) {
  const isSideA = side === 'A'
  const participantId = isSideA ? match.participantAId : match.participantBId
  const part1Scores = isSideA ? match.scoresPart1A : match.scoresPart1B
  const part2Score = isSideA ? match.scorePart2A : match.scorePart2B
  const factor = isSideA ? match.factorA : match.factorB
  const forfeit = isSideA ? match.forfeitA : match.forfeitB
  const total = isSideA ? match.finalScoreA : match.finalScoreB
  const off = disabled || forfeit

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-44 font-medium">{participantFullName(competitionData, participantId)} {forfeit && <Chip size="sm" color="danger" variant="flat">forfait</Chip>}</div>
      {[0, 1, 2].map((i) => (
        <NumberField key={i} className="w-[4.5rem]" ariaLabel={`Partie 1, score ${i + 1}`} value={part1Scores[i]} isDisabled={off}
          onChange={(n) => onEdit((x) => { (isSideA ? x.scoresPart1A : x.scoresPart1B)[i] = n })} />
      ))}
      <span className="text-sm text-default-500">P2</span>
      <NumberField className="w-[4.5rem]" ariaLabel="Partie 2" value={part2Score} isDisabled={off}
        onChange={(n) => onEdit((x) => { if (isSideA) x.scorePart2A = n; else x.scorePart2B = n })} />
      <span className="text-sm text-default-500">Facteur</span>
      <NumberField className="w-[4.5rem]" ariaLabel="Facteur (1 par défaut)" value={factor ?? 1} isDisabled={factorDisabled || forfeit}
        onChange={(n) => onEdit((x) => { if (isSideA) x.factorA = n ?? 1; else x.factorB = n ?? 1 })} />
      <span className="ml-auto w-16 text-right text-xl font-semibold tabular-nums">{total.toFixed(2)}</span>
    </div>
  )
}
