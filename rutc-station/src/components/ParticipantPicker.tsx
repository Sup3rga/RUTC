import { useEffect, useMemo, useState } from 'react'
import { Button, Card, CardBody, Chip, Input } from '@heroui/react'
import { Clock, Search, UserRound } from 'lucide-react'
import { getParticipants, type Participant } from '../api'

/** Regroupe les participants par match (dans l'ordre reçu) : un groupe = les 2 adversaires d'un même match. */
function groupByMatch(list: Participant[]) {
  const groups = new Map<string, Participant[]>()
  list.forEach((p) => groups.set(p.matchId, [...(groups.get(p.matchId) || []), p]))
  return [...groups.values()]
}

/** Onglet « Participant » : choix du nom, par match (2 par 2). */
export default function ParticipantPicker({ info, error: externalError, onChoose }: { info: string; error: string; onChoose: (p: Participant) => void }) {
  const [list, setList] = useState<Participant[]>([])
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let alive = true
    const load = async () => {
      try { const l = await getParticipants(); if (alive) { setList(l); setError('') } }
      catch (e) { if (alive) { setList([]); setError(String(e)) } }
    }
    void load()
    const id = setInterval(load, 3000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    return groupByMatch(list).filter((g) => !q || g.some((p) => p.name.toLowerCase().includes(q)))
  }, [list, query])

  const shownError = externalError || error
  return (
    <div className="flex flex-col gap-4">
      <Input className="max-w-sm" variant="bordered" size="sm" placeholder="Rechercher un participant" aria-label="Rechercher un participant"
        startContent={<Search size={16} />} value={query} onValueChange={setQuery} />
      {shownError && <p className="text-sm text-danger">{shownError}</p>}
      {info && !shownError && <p className="text-sm text-default-600">{info}</p>}
      {!groups.length && !shownError && <p className="text-default-500">Aucun participant disponible pour le moment.</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => (
          <Card key={group[0].matchId} shadow="sm">
            <CardBody className="gap-3 p-4">
              <div className="flex items-center justify-between gap-2">
                {group[0].friendly
                  ? <Chip size="sm" color="secondary" variant="flat">Match amical</Chip>
                  : <span className="truncate text-sm font-semibold text-default-700">{group[0].title}</span>}
                {group[0].time && <Chip size="sm" variant="flat" startContent={<Clock size={12} />}>{group[0].time}</Chip>}
              </div>
              <div className="flex flex-col gap-2">
                {group.map((p) => (
                  <Button key={p.side} variant="bordered" className="h-12 justify-start gap-3 border-divider bg-white text-navy data-[hover=true]:border-gold" isDisabled={p.taken}
                    startContent={<UserRound size={16} />} onPress={() => onChoose(p)}>
                    <span className={`truncate font-semibold ${p.taken ? 'line-through' : ''}`}>{p.name}</span>
                    {p.taken && <Chip size="sm" variant="flat" className="ml-auto">Déjà choisi</Chip>}
                  </Button>
                ))}
              </div>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  )
}
