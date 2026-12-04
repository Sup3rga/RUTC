import { useEffect, useRef } from 'react'
import { Button } from '@heroui/react'
import { VolumeX } from 'lucide-react'
import { liveMatchStore } from '@/lib/store'
import { useTick } from '@/hooks/useTick'
import { playEnd, playTick, soundConfigStore, soundControlStore, stopAllSounds, stopEnd } from '@/lib/sound'

/**
 * Surveille les minuteurs en cours et joue les sons :
 *  - un son à chaque seconde pendant les 10 dernières secondes ;
 *  - une sonnerie en boucle (5 s) quand le temps est écoulé.
 * Monté dans la fenêtre principale ET dans la fenêtre de présentation ;
 * le réglage « Jouer sur » décide laquelle fait du bruit.
 */
export default function TimerSounds({ windowKind }: { windowKind: 'main' | 'presentation' }) {
  const control = soundControlStore.use()
  const lastTick = useRef<Record<string, number>>({})
  const ended = useRef<Set<string>>(new Set())

  // « Couper le son » demandé depuis n'importe quelle fenêtre
  useEffect(() => { stopEnd() }, [control.stopAt])

  // Certains navigateurs exigent un geste de l'utilisateur avant le premier son : on le « débloque » au premier clic.
  useEffect(() => {
    const unlock = () => { const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA='); a.volume = 0; void a.play().catch(() => {}) }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    const id = setInterval(() => {
      const cfg = soundConfigStore.get()
      if (!cfg.enabled || !(cfg.playOn === 'both' || cfg.playOn === windowKind)) return
      const now = Date.now()
      for (const [matchId, t] of Object.entries(liveMatchStore.get().matchTimers)) {
        if (!t.isRunning) { delete lastTick.current[matchId]; continue }
        const left = (t.endTime - now) / 1000
        if (left > 0) {
          const sec = Math.ceil(left)
          if (sec <= 10 && lastTick.current[matchId] !== sec) { lastTick.current[matchId] = sec; playTick(cfg) }
        } else {
          const key = `${matchId}:${t.endTime}`
          if (!ended.current.has(key)) {
            ended.current.add(key)
            if (now - t.endTime < 3000) playEnd(cfg) // pas de sonnerie pour un minuteur déjà expiré depuis longtemps
          }
        }
      }
    }, 100)
    return () => clearInterval(id)
  }, [windowKind])

  return null
}

/** Bouton flottant visible pendant que la sonnerie de fin tourne. */
export function StopSoundButton() {
  useTick(250)
  const { playingUntil } = soundControlStore.use()
  if (Date.now() >= playingUntil) return null
  return (
    <div className="no-print fixed bottom-6 right-6 z-50">
      <Button color="danger" size="lg" className="shadow-xl" startContent={<VolumeX size={18} />} onPress={stopAllSounds}>Couper le son</Button>
    </div>
  )
}
