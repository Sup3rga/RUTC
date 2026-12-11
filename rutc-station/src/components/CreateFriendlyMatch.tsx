import { Input, Button, Card, CardBody } from '@heroui/react'
import { Users, Loader2 } from 'lucide-react'
import { useState } from 'react'

export default function CreateFriendlyMatch({ onCreate, onClose }: { onCreate: (match: { nameA: string; nameB: string }) => void; onClose?: () => void }) {
  const [nameA, setNameA] = useState('')
  const [nameB, setNameB] = useState('')
  const [creating, setCreating] = useState(false)

  const create = async () => {
    if (!nameA.trim() || !nameB.trim()) return
    setCreating(true)
    try {
      onCreate({ nameA: nameA.trim(), nameB: nameB.trim() })
      setNameA('')
      setNameB('')
    } catch (e) {
      console.error('Erreur:', e)
    } finally {
      setCreating(false)
    }
  }

  return (
    <Card shadow="sm" className="max-w-md">
      <CardBody className="p-6">
        <h3 className="text-lg font-bold text-center mb-4">Match amical</h3>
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
            size="md"
            className="flex-1"
            isLoading={creating}
            startContent={creating ? <Loader2 size={18} /> : <Users size={16} />}
            onPress={create}
          >
            Créer le match
          </Button>
          {onClose && (
            <Button
              color="default"
              variant="flat"
              size="md"
              onPress={onClose}
              isDisabled={creating}
            >
              Annuler
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  )
}
