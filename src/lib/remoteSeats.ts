// Places des postes participants (application RUTC Station) : un nom pris par un poste devient indisponible pour les autres.
// Indépendant du verrou de saisie (remoteLocks) : un poste n'empêche jamais le bureau ou un téléphone de saisir.
// Le bureau est l'autorité : tout vit ici, en mémoire (comme les verrous).
import { useSyncExternalStore } from 'react'
import { LOCK_TTL_MS } from './remoteProtocol'

export type SeatSide = 'A' | 'B'
export interface HeldSeat { clientId: string; name: string; until: number }

let seats: Record<string, Partial<Record<SeatSide, HeldSeat>>> = {}
const listeners = new Set<() => void>()
const emit = () => { seats = { ...seats }; listeners.forEach((l) => l()) }

export const subscribeSeats = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback) } }

/** Place valide (non expirée) d'un côté du match, ou null. */
export function seatOf(matchId: string, side: SeatSide): HeldSeat | null {
  const seat = seats[matchId]?.[side]
  return seat && seat.until > Date.now() ? seat : null
}

export const hasSeats = (matchId: string) => !!(seatOf(matchId, 'A') || seatOf(matchId, 'B'))

/** Prend ou renouvelle la place. Retourne false si un AUTRE poste la détient. Un poste n'occupe jamais deux places à la fois. */
export function claimSeat(matchId: string, side: SeatSide, clientId: string, name: string): boolean {
  const current = seatOf(matchId, side)
  if (current && current.clientId !== clientId) return false
  let changed = !(current && current.name === name)
  // Même poste ailleurs (autre côté, autre match) : l'ancienne place est libérée.
  for (const id of Object.keys(seats)) {
    for (const s of ['A', 'B'] as SeatSide[]) {
      const held = seats[id]?.[s]
      if (held && held.clientId === clientId && !(id === matchId && s === side)) {
        seats[id] = { ...seats[id], [s]: undefined }
        changed = true
      }
    }
  }
  seats[matchId] = { ...seats[matchId], [side]: { clientId, name, until: Date.now() + LOCK_TTL_MS } }
  if (changed) emit()
  return true
}

/** Libère la place (si `clientId` est donné, seulement s'il en est le détenteur). */
export function releaseSeat(matchId: string, side: SeatSide, clientId?: string) {
  const held = seats[matchId]?.[side]
  if (!held || (clientId && held.clientId !== clientId)) return
  seats[matchId] = { ...seats[matchId], [side]: undefined }
  emit()
}

/** Libère les deux places d'un match (match terminé). */
export function releaseMatchSeats(matchId: string) {
  if (!seats[matchId] || (!seats[matchId].A && !seats[matchId].B)) return
  delete seats[matchId]
  emit()
}

/** Supprime les places expirées : un poste silencieux (arrêt, réseau) perd son nom après 30 s. */
export function sweepSeats() {
  const now = Date.now()
  let changed = false
  for (const id of Object.keys(seats)) {
    for (const s of ['A', 'B'] as SeatSide[]) {
      const held = seats[id]?.[s]
      if (held && held.until <= now) { seats[id] = { ...seats[id], [s]: undefined }; changed = true }
    }
  }
  if (changed) emit()
}

/** Places du match, pour l'affichage (écran Matchs). Référence stable tant que rien ne change. */
export function useRemoteSeats(matchId: string) {
  return useSyncExternalStore(subscribeSeats, () => seats[matchId])
}
