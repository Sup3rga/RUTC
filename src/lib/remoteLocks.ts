// Verrous de saisie : un seul appareil à la fois peut modifier un match (scores, minuteur, validation).
// Le bureau est l'autorité : les verrous vivent ici, en mémoire (ils disparaissent au redémarrage).
import { useSyncExternalStore } from 'react'
import { LOCK_TTL_MS } from './remoteProtocol'

export interface HeldLock { clientId: string; name: string; until: number }

let locks: Record<string, HeldLock> = {}
const listeners = new Set<() => void>()
const emit = () => { locks = { ...locks }; listeners.forEach((l) => l()) }

export const subscribeLocks = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback) } }

/** Verrou valide (non expiré) du match, ou null. */
export const lockOf = (matchId: string): HeldLock | null => {
  const lock = locks[matchId]
  return lock && lock.until > Date.now() ? lock : null
}

/** Prend ou renouvelle le verrou pour cet appareil. Retourne false si un AUTRE appareil le détient. */
export function claimLock(matchId: string, clientId: string, name: string): boolean {
  const current = lockOf(matchId)
  if (current && current.clientId !== clientId) return false
  const sameOwner = current?.clientId === clientId && current.name === name
  locks[matchId] = { clientId, name, until: Date.now() + LOCK_TTL_MS }
  if (!sameOwner) emit() // un simple renouvellement ne change rien à l'affichage
  return true
}

/** Libère le verrou (si `clientId` est donné, seulement s'il en est le détenteur). */
export function releaseLock(matchId: string, clientId?: string) {
  const current = locks[matchId]
  if (!current || (clientId && current.clientId !== clientId)) return
  delete locks[matchId]
  emit()
}

/** Le bureau reprend la main. */
export const forceReleaseLock = (matchId: string) => releaseLock(matchId)

/** Supprime les verrous expirés (appelée régulièrement). */
export function sweepLocks() {
  const now = Date.now()
  const expired = Object.keys(locks).filter((id) => locks[id].until <= now)
  if (!expired.length) return
  expired.forEach((id) => { delete locks[id] })
  emit()
}

/** Verrou du match, pour l'affichage (écran Matchs du bureau). */
export function useRemoteLock(matchId: string): HeldLock | null {
  return useSyncExternalStore(subscribeLocks, () => lockOf(matchId))
}
