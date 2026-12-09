import { useEffect, useRef } from 'react'
import { Button } from '@heroui/react'
import { VolumeX } from 'lucide-react'
import { liveMatchStore } from '@/lib/store'
import { useTick } from '@/hooks/useTick'
import { installAudioUnlock, playEnd, playTick, soundConfigStore, soundControlStore, stopAllSounds, stopEnd } from '@/lib/sound'

/** Une sonnerie manquée (fenêtre ralentie par le système) est encore jouée si le temps est écoulé depuis moins que ça. */
const END_GRACE_MS = 15_000

/**
 * Surveille les minuteurs en cours et joue les sons :
 *  - un son à chaque seconde pendant les 10 dernières secondes ;
 *  - une sonnerie en boucle (5 s) quand le temps est écoulé.
 * Monté dans la fenêtre principale ET dans la fenêtre de présentation ;
 * le réglage « Jouer sur » décide laquelle fait du bruit.
 */
export default function TimerSounds({ windowKind }: { windowKind: 'main' | 'presentation' }) {
  const control = soundControlStore.use()
  // Dernière seconde jouée et sonnerie déjà jouée, par minuteur. La clé contient l'heure de fin : un redémarrage repart de zéro.
  const lastTick = useRef<Record<string, string>>({})
  const ended = useRef<Set<string>>(new Set())

  // « Couper le son » demandé depuis n'importe quelle fenêtre
  useEffect(() => { stopEnd() }, [control.stopAt])

  // Le navigateur refuse tout son avant un geste de l'utilisateur DANS CETTE FENÊTRE : on le débloque dès le premier geste.
  useEffect(() => installAudioUnlock(), [])

  useEffect(() => {
    const check = () => {
      const cfg = soundConfigStore.get()
      if (!cfg.enabled || !(cfg.playOn === 'both' || cfg.playOn === windowKind)) return
      const now = Date.now()
      const timers = liveMatchStore.get().matchTimers
      for (const [matchId, t] of Object.entries(timers) as [string, any][]) {
        // Minuteur à l'arrêt, en pause ou en préparation : rien à jouer, et on oublie ce qui avait été joué.
        if (!t.isRunning || t.prepUntil) { delete lastTick.current[matchId]; continue }
        const left = (t.endTime - now) / 1000
        const run = `${matchId}:${t.endTime}`
        if (left > 0) {
          const sec = Math.ceil(left)
          if (sec <= 10 && lastTick.current[matchId] !== `${run}:${sec}`) { lastTick.current[matchId] = `${run}:${sec}`; playTick(cfg) }
        } else if (!ended.current.has(run)) {
          ended.current.add(run)
          if (now - t.endTime < END_GRACE_MS) playEnd(cfg) // pas de sonnerie pour un minuteur déjà expiré depuis longtemps
        }
      }
    }
    const id = setInterval(check, 100)
    // Une fenêtre masquée ou en arrière-plan ralentit ses minuteries : on revérifie dès qu'elle redevient active.
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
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
