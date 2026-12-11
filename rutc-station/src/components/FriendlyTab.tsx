import { useEffect, useRef, useState } from 'react'
import { Button, Card, CardBody, Chip, CircularProgress, Input } from '@heroui/react'
import { Check, LogOut, Send, UserRound, X } from 'lucide-react'
import { friendlyInvite, friendlyJoin, friendlyLeave, friendlyRespond, type FriendlyState } from '../api'

const NAME_KEY = 'rutc.friendlyName'

/** Onglet « Match amical » : on saisit d'abord son nom complet, puis on voit les joueurs en attente et on s'invite mutuellement. */
export default function FriendlyTab({ state, onRefresh }: { state: FriendlyState; onRefresh: () => void }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const joinedRef = useRef({ joined: state.joined, competitionId: state.competitionId })
  joinedRef.current = { joined: state.joined, competitionId: state.competitionId }

  // En quittant l'onglet, on quitte aussi la salle d'attente (sinon d'autres joueurs inviteraient un poste qui n'est plus là).
  useEffect(() => () => { if (joinedRef.current.joined) void friendlyLeave(joinedRef.current.competitionId) }, [])

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn(); onRefresh() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }

  const join = () => act(async () => {
    const full = name.trim().replace(/\s+/g, ' ')
    if (full.split(' ').length < 2) throw 'Saisissez votre nom complet (prénom et nom).'
    localStorage.setItem(NAME_KEY, full)
    await friendlyJoin(state.competitionId, full)
  })

  if (!state.competitionId) return <p className="text-default-500">Aucune compétition active sur l’ordinateur central.</p>

  // Étape 1 : le nom complet est obligatoire avant de voir la liste.
  if (!state.joined) {
    return (
      <Card className="max-w-xl">
        <CardBody className="gap-4 p-6">
          <p className="text-sm text-default-600">Saisissez votre nom complet pour rejoindre la liste d’attente des matchs amicaux.</p>
          <Input label="Nom complet" placeholder="Prénom Nom" variant="bordered" value={name} onValueChange={setName} autoComplete="off" onKeyDown={(e) => { if (e.key === 'Enter') void join() }} />
          {error && <p className="text-sm text-danger">{error}</p>}
          <div><Button color="primary" isLoading={busy} startContent={!busy && <Send size={16} />} onPress={join}>Rejoindre la liste d’attente</Button></div>
        </CardBody>
      </Card>
    )
  }

  const pendingTo = (id: string) => state.outgoing.find((i) => i.toId === id && i.status === 'pending')
  const refusedBy = (id: string) => state.outgoing.find((i) => i.toId === id && i.status === 'refused')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider bg-white p-4">
        <span className="flex items-center gap-3">
          <CircularProgress aria-label="En attente d’un adversaire" size="sm" color="secondary" isIndeterminate />
          <span><b className="text-primary">{name || 'Vous'}</b> · en attente d’un adversaire</span>
        </span>
        <Button variant="bordered" startContent={<LogOut size={16} />} isDisabled={busy} onPress={() => act(() => friendlyLeave(state.competitionId))}>Quitter la liste</Button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      {state.incoming.map((i) => (
        <Card key={i.id} shadow="sm" className="border-2 border-secondary">
          <CardBody className="flex-row flex-wrap items-center justify-between gap-3 p-4">
            <span className="text-lg"><b className="text-primary">{i.fromName}</b> vous propose un match amical.</span>
            <span className="flex gap-2">
              <Button color="primary" isDisabled={busy} startContent={<Check size={16} />} onPress={() => act(() => friendlyRespond(state.competitionId, i.id, true))}>Accepter</Button>
              <Button color="danger" variant="flat" isDisabled={busy} startContent={<X size={16} />} onPress={() => act(() => friendlyRespond(state.competitionId, i.id, false))}>Refuser</Button>
            </span>
          </CardBody>
        </Card>
      ))}

      <h2 className="text-lg font-semibold text-primary">Joueurs en attente</h2>
      {!state.lobby.length && <p className="text-default-500">Aucun autre joueur n’est en attente pour le moment.</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {state.lobby.map((p) => {
          const pending = pendingTo(p.clientId)
          const refused = refusedBy(p.clientId)
          return (
            <Card key={p.clientId} shadow="sm">
              <CardBody className="gap-3 p-4">
                <span className="flex items-center gap-2 font-semibold text-navy"><UserRound size={16} /><span className="truncate">{p.name}</span></span>
                {pending ? (
                  <Chip variant="flat" startContent={<CircularProgress aria-label="Attente de la réponse" size="sm" isIndeterminate classNames={{ svg: 'size-5' }} />}>En attente de sa réponse</Chip>
                ) : (
                  <>
                    {refused && <Chip size="sm" color="danger" variant="flat">Invitation refusée</Chip>}
                    <Button color="primary" variant="bordered" isDisabled={busy} onPress={() => act(() => friendlyInvite(state.competitionId, p.clientId))}>Proposer un match</Button>
                  </>
                )}
              </CardBody>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
