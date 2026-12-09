// Calcul du minuteur affiché sur le poste.
//
// Le Manager publie des heures ABSOLUES (`endAt` = fin du minuteur, `prepAt` = fin du compte à rebours de 5 s) et la Station
// mesure le décalage d'horloge (`clockOffset`). Résultat : le temps restant se calcule à chaque image, sans dépendre de
// l'âge de l'instantané (les secondes « restantes » d'un instantané ne valent qu'à l'instant où il a été construit).
import { useEffect, useRef, useState } from 'react'
import type { Status } from './api'

export const PREP_SECONDS = 5

export interface TimerView {
  part: 1 | 2
  /** Secondes avant le départ (> 0 : compte à rebours en cours). */
  prepLeft: number
  running: boolean
  /** Secondes restantes de la partie. */
  left: number
}

/** `stAt` : instant (heure locale) où `st` a été reçu. `now` : heure locale actuelle. */
export function computeTimer(st: Status, stAt: number, now: number): TimerView | null {
  const t = st.timer
  if (!t) return null
  const absolute = st.clockOffset != null
  const managerNow = now + (st.clockOffset ?? 0)
  const age = (now - stAt) / 1000 // secondes depuis la réception (ancien Manager sans heures absolues)
  const part = t.part === 2 ? 2 : 1

  const inPrep = (typeof t.prepAt === 'number' && absolute) || (t.prep ?? 0) > 0
  if (inPrep) {
    const prepLeft = typeof t.prepAt === 'number' && absolute ? (t.prepAt - managerNow) / 1000 : (t.prep ?? 0) - age
    if (prepLeft > 0) return { part, prepLeft, running: false, left: t.left }
    // Compte à rebours fini : le minuteur est considéré parti à l'instant prévu (le Manager confirme dans l'instantané suivant).
    return { part, prepLeft: 0, running: true, left: Math.max(0, t.left + prepLeft) }
  }
  if (t.running) {
    const left = typeof t.endAt === 'number' && absolute ? (t.endAt - managerNow) / 1000 : t.left - age
    return { part, prepLeft: 0, running: true, left: Math.max(0, left) }
  }
  return { part, prepLeft: 0, running: false, left: Math.max(0, t.left) }
}

/** Heure locale rafraîchie toutes les `ms` millisecondes. */
export function useNow(ms = 100) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/**
 * Secondes entières affichées (arrondi supérieur) qui ne remontent JAMAIS tant que le même décompte continue :
 * une petite correction d'horloge ne peut plus faire repasser 01:06 à 01:07.
 */
export function useMonotonicSeconds(seconds: number, counting: boolean, resetKey: string) {
  const last = useRef<{ key: string; value: number } | null>(null)
  const value = Math.ceil(Math.max(0, seconds) - 1e-6)
  if (!counting) { last.current = null; return value }
  if (last.current && last.current.key === resetKey) return (last.current.value = Math.min(last.current.value, value))
  last.current = { key: resetKey, value }
  return value
}

export const mmss = (s: number) => {
  s = Math.max(0, Math.floor(s))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}
