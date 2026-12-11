import { useState } from 'react'
import { Button, Input, Card, CardBody, CardHeader, Checkbox } from '@heroui/react'
import { Users, Loader2, Plus, X } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { generateId } from '@/lib/factory'
import { calculateMatchScores } from '@/lib/engine/scoring'

/** Crée un match amical avec des noms personnalisés (non liés aux participants). */
export default function FriendlyMatchCreator({ competitionData, onClose }: { competitionData: CompetitionData; onClose: () => void }) {
  const [nameA, setNameA] = useState('')
  const [nameB, setNameB] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const create = () => {
    if (!nameA.trim() || !nameB.trim()) {
      setError('Les deux noms sont obligatoires.')
      return
    }
    if (nameA.trim() === nameB.trim()) {
      setError('Les deux noms doivent être différents.')
      return
    }
    setCreating(true)
    setError('')

    updateActiveCompetition((data) => {
      const match = {
        id: generateId(),
        stage: 'friendly',
        participantAId: `friendly-${generateId()}`,
        participantBId: `friendly-${generateId()}`,
        scoresPart1A: [null, null, null],
        scoresPart1B: [null, null, null],
        scorePart2A: null,
        scorePart2B: null,
        factorA: 1,
        factorB: 1,
        forfeitA: false,
        forfeitB: false,
        finalScoreA: 0,
        finalScoreB: 0,
        isDone: false,
        scheduledDay: undefined,
        scheduledTime: '11:40',
        // Stockage des noms personnalisés pour les matchs amicaux
        friendlyNameA: nameA.trim(),
        friendlyNameB: nameB.trim(),
      }
      calculateMatchScores(match)
      data.matches.push(match)
    })
    setCreating(false)
    onClose()
  }

  return (
    <Card shadow="sm" className="max-w-md">
      <CardHeader className="p-4 border-b border-divider">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <Users size={18} /> Créer un match amical
        </h3>
      </CardHeader>
      <CardBody className="p-4">
        {error && <p className="mb-3 text-sm text-danger">{error}</p>}
        <div className="grid gap-3 mb-4">
          <Input
            placeholder="Nom du joueur A"
            value={nameA}
            onValueChange={setNameA}
            isDisabled={creating}
            startContent={<Users size={16} />}
          />
          <Input
            placeholder="Nom du joueur B"
            value={nameB}
            onValueChange={setNameB}
            isDisabled={creating}
            startContent={<Users size={16} />}
          />
        </div>
        <div className="flex gap-2">
          <Button
            color="primary"
            size="lg"
            isLoading={creating}
            startContent={creating ? <Loader2 size={18} /> : <Plus size={16} />}
            onPress={create}
            className="flex-1"
          >
            Créer le match
          </Button>
          <Button variant="bordered" size="lg" onPress={onClose} startContent={<X size={16} />}>
            Annuler
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

// Étendre le type Match pour inclure les noms amicaux
declare module '@/types' {
  interface Match {
    friendlyNameA?: string
    friendlyNameB?: string
  }
}