import { Chip } from '@heroui/react'
import type { Match } from '@/types'

/** Pastille de statut d'un match. */
export default function MatchStatus({ match, isLive }: { match: Match; isLive: boolean }) {
  if (match.isDone) return <Chip size="sm" color="success" variant="flat">Terminé</Chip>
  if (isLive) return <Chip size="sm" color="warning" variant="flat">À l’écran</Chip>
  return <Chip size="sm" variant="flat">À jouer</Chip>
}
