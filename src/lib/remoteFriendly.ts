// Salle d'attente des matchs amicaux proposés depuis les postes Station.
// Le bureau est l'autorité : tout vit ici, en mémoire (comme les places et les verrous). Aucune persistance : si le Manager redémarre,
// les postes se réinscrivent seuls à leur prochain signe de vie.
import { LOCK_TTL_MS } from './remoteProtocol'
import type { RemoteFriendly } from './remoteProtocol'

interface Waiting { clientId: string; name: string; until: number }
interface Invite { id: string; fromId: string; toId: string; status: 'pending' | 'refused'; until: number }

const INVITE_TTL_MS = 60_000     // une invitation sans réponse expire
const REFUSED_SHOWN_MS = 10_000  // un refus reste visible quelques secondes pour l'invitant

let lobby: Record<string, Waiting> = {}
let invites: Invite[] = []
const listeners = new Set<() => void>()
const emit = () => { lobby = { ...lobby }; invites = [...invites]; listeners.forEach((l) => l()) }
let counter = 0

export const subscribeFriendly = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback) } }

const waiting = (id: string) => (lobby[id] && lobby[id].until > Date.now() ? lobby[id] : null)

/** Entre dans la liste d'attente, ou renouvelle sa place (sans notification si rien ne change). Retourne false si le nom est déjà pris. */
export function joinLobby(clientId: string, name: string): boolean {
  // Deux joueurs en attente ne peuvent pas porter le même nom (on ne saurait plus qui est qui).
  const same = Object.values(lobby).some((p) => p.clientId !== clientId && p.until > Date.now() && p.name.toLowerCase() === name.toLowerCase())
  if (same) return false
  const current = waiting(clientId)
  lobby[clientId] = { clientId, name, until: Date.now() + LOCK_TTL_MS }
  if (!current || current.name !== name) emit()
  return true
}

/** Retire un joueur et toutes les invitations qui le concernent. */
export function leaveLobby(clientId: string) {
  const hadPlayer = !!lobby[clientId]
  const before = invites.length
  delete lobby[clientId]
  invites = invites.filter((i) => i.fromId !== clientId && i.toId !== clientId)
  if (hadPlayer || before !== invites.length) emit()
}

/** Vide toute la salle (option désactivée sur le Manager). */
export function clearLobby() {
  if (!Object.keys(lobby).length && !invites.length) return
  lobby = {}; invites = []; emit()
}

/** `fromId` propose un match à `toId`. Les deux doivent être en attente. Une seule invitation en cours par invitant. */
export function invite(fromId: string, toId: string): boolean {
  if (fromId === toId || !waiting(fromId) || !waiting(toId)) return false
  invites = invites.filter((i) => i.fromId !== fromId)
  invites.push({ id: `inv${Date.now().toString(36)}${(counter++).toString(36)}`, fromId, toId, status: 'pending', until: Date.now() + INVITE_TTL_MS })
  emit()
  return true
}

/** Réponse du joueur invité. Accepter retourne les deux joueurs (le Manager crée alors le match) ; refuser retourne null. */
export function respond(inviteId: string, responderId: string, accept: boolean): { from: Waiting; to: Waiting } | null {
  const found = invites.find((i) => i.id === inviteId && i.toId === responderId && i.status === 'pending' && i.until > Date.now())
  if (!found) return null
  if (!accept) {
    found.status = 'refused'; found.until = Date.now() + REFUSED_SHOWN_MS
    emit()
    return null
  }
  const from = waiting(found.fromId)
  const to = waiting(found.toId)
  if (!from || !to) { invites = invites.filter((i) => i.id !== found.id); emit(); return null }
  // Les deux joueurs quittent la salle : leurs autres invitations n'ont plus lieu d'être.
  delete lobby[from.clientId]; delete lobby[to.clientId]
  invites = invites.filter((i) => ![i.fromId, i.toId].some((id) => id === from.clientId || id === to.clientId))
  emit()
  return { from, to }
}

/** Supprime les joueurs silencieux (30 s) et les invitations expirées. */
export function sweepFriendly() {
  const now = Date.now()
  let changed = false
  for (const id of Object.keys(lobby)) if (lobby[id].until <= now) { delete lobby[id]; changed = true }
  const kept = invites.filter((i) => i.until > now && !!lobby[i.fromId] && !!lobby[i.toId])
  if (kept.length !== invites.length) { invites = kept; changed = true }
  if (changed) emit()
}

/** Partie « friendly » de l'instantané. */
export function friendlySnapshot(enabled: boolean): RemoteFriendly {
  const players = Object.values(lobby).filter((p) => p.until > Date.now())
  const nameOf = (id: string) => lobby[id]?.name || ''
  return {
    enabled,
    lobby: enabled ? players.map((p) => ({ clientId: p.clientId, name: p.name })) : [],
    invites: enabled ? invites.filter((i) => i.until > Date.now()).map((i) => ({ id: i.id, fromId: i.fromId, fromName: nameOf(i.fromId), toId: i.toId, toName: nameOf(i.toId), status: i.status })) : [],
  }
}
