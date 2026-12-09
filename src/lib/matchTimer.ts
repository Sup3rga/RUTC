// Démarrage du minuteur d'un match avec compte à rebours de préparation (5 s) quand des postes participants sont installés.
// Pendant la préparation : minuteur à l'arrêt, durée complète affichée (`prepUntil` est posé) ; il démarre à l'échéance.
import { liveMatchStore } from '@/lib/store'
import { hasSeats } from '@/lib/remoteSeats'

export const PREP_SECONDS = 5

/** Démarre ou reprend le minuteur. Départ d'une partie (temps complet) avec des postes installés : compte à rebours d'abord. */
export function startMatchTimer(matchId: string, fullSeconds: number) {
  liveMatchStore.set((live) => {
    const x = live.matchTimers[matchId]
    if (!x || x.isRunning || x.prepUntil || !(x.remainingSeconds > 0)) return
    if (x.remainingSeconds >= fullSeconds - 0.5 && hasSeats(matchId)) x.prepUntil = Date.now() + PREP_SECONDS * 1000
    else { x.endTime = Date.now() + x.remainingSeconds * 1000; x.isRunning = true }
  })
}

/** Lance les minuteurs dont le compte à rebours est terminé (appelée régulièrement par le pont distant). */
export function activatePreparedTimers() {
  const now = Date.now()
  if (!Object.values(liveMatchStore.get().matchTimers).some((t: any) => t.prepUntil && t.prepUntil <= now)) return
  liveMatchStore.set((live) => {
    for (const t of Object.values(live.matchTimers) as any[]) {
      if (t.prepUntil && t.prepUntil <= now) { delete t.prepUntil; t.endTime = now + t.remainingSeconds * 1000; t.isRunning = true }
    }
  })
}
