import { Card, CardBody, Chip } from '@heroui/react'
import { Lock } from 'lucide-react'
import type { RemoteMatch, RemoteSnapshot } from '@/lib/remoteProtocol'
import { identity } from './useRemote'

function Status({ match, today }: { match: RemoteMatch; today: string }) {
  if (match.done) return <Chip size="sm" color="success" variant="flat">Terminé</Chip>
  if (match.lock && match.lock.clientId !== identity.clientId) {
    return <Chip size="sm" variant="flat" startContent={<Lock size={12} className="ml-1" />}>Occupé</Chip>
  }
  return match.day < today ? <Chip size="sm" color="warning" variant="flat">En retard</Chip> : <Chip size="sm" color="primary" variant="flat">À jouer</Chip>
}

function Row({ match, today, onOpen }: { match: RemoteMatch; today: string; onOpen: (id: string) => void }) {
  return (
    <Card shadow="sm" isPressable onPress={() => onOpen(match.id)} className="w-full">
      <CardBody className="gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <small className="truncate text-default-500">{match.time} · {match.title}</small>
          <Status match={match} today={today} />
        </div>
        <div className="font-medium">{match.a.name} <span className="text-default-400">contre</span> {match.b.name}</div>
      </CardBody>
    </Card>
  )
}

/** Liste des matchs du jour : à jouer, puis terminés. */
export default function MatchList({ snapshot, onOpen }: { snapshot: RemoteSnapshot | null; onOpen: (id: string) => void }) {
  if (!snapshot) return <p className="py-16 text-center text-default-500">En attente des données…</p>
  const todo = snapshot.matches.filter((m) => !m.done)
  const done = snapshot.matches.filter((m) => m.done)
  return (
    <div className="grid gap-3">
      {snapshot.competitionName && <div><Chip variant="flat">{snapshot.competitionName}</Chip></div>}
      <h2 className="mt-1 text-lg font-semibold">À jouer</h2>
      {todo.length ? todo.map((m) => <Row key={m.id} match={m} today={snapshot.today} onOpen={onOpen} />) : <p className="py-6 text-center text-default-500">Aucun match à jouer pour le moment.</p>}
      {done.length > 0 && <h2 className="mt-3 text-lg font-semibold">Terminés aujourd’hui</h2>}
      {done.map((m) => <Row key={m.id} match={m} today={snapshot.today} onOpen={onOpen} />)}
    </div>
  )
}
