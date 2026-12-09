import { Users } from 'lucide-react'
import { useRemoteSeats } from '@/lib/remoteSeats'

/** Postes participants (RUTC Station) installés sur ce match. */
export default function SeatStatus({ matchId }: { matchId: string }) {
  const seats = useRemoteSeats(matchId)
  if (!seats || (!seats.A && !seats.B)) return null
  const label = (seat?: { name: string }) => (seat ? seat.name : 'en attente')
  return (
    <span className="flex items-center gap-2 rounded-lg bg-success-50 px-3 py-1.5 text-sm text-success-700">
      <Users size={16} />Postes : {label(seats.A)} · {label(seats.B)}
    </span>
  )
}
