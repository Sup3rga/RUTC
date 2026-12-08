import { useState } from 'react'
import { Button } from '@heroui/react'
import { Volume2, VolumeX } from 'lucide-react'
import MobileHeader from './MobileHeader'
import MatchList from './MatchList'
import MatchEntry from './MatchEntry'
import { isSoundOn, setSoundOn } from './sound'
import { useRemote } from './useRemote'

/** Saisie mobile : extension de l'application bureau (liste des matchs -> saisie d'un match). */
export default function MobileApp() {
  const remote = useRemote()
  const [openId, setOpenId] = useState<string | null>(null)
  const [sound, setSound] = useState(isSoundOn())
  const match = openId ? remote.snapshot?.matches.find((m) => m.id === openId) : undefined

  const soundButton = (
    <Button isIconOnly size="sm" variant="light" className="text-white" aria-label={sound ? 'Couper les sons du téléphone' : 'Activer les sons du téléphone'}
      onPress={() => { setSoundOn(!sound); setSound(!sound) }}>
      {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
    </Button>
  )

  return (
    <div className="min-h-screen bg-background text-foreground">
      {match ? (
        <MatchEntry key={match.id} match={match} remote={remote} onBack={() => setOpenId(null)} soundButton={soundButton} />
      ) : (
        <>
          <MobileHeader live={remote.live} title="RUTC Manager" subtitle="Saisie des scores" />
          <main className="mx-auto max-w-[720px] p-3 pb-10">
            {remote.error && <p className="mb-3 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{remote.error}</p>}
            <MatchList snapshot={remote.snapshot} onOpen={setOpenId} />
          </main>
        </>
      )}
    </div>
  )
}
