// Connexion à l'application bureau : instantané en temps réel (WebSocket, avec secours HTTP) et envoi fiable des commandes.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RemoteCommand, RemoteSnapshot } from '@/lib/remoteProtocol'

export const token = new URLSearchParams(location.search).get('t') || ''

/** Identité stable de cet appareil (verrous) : identifiant aléatoire + nom lisible. */
function loadIdentity() {
  let id = ''
  try { id = localStorage.getItem('rutc.clientId') || '' } catch { /* stockage indisponible */ }
  if (id.length < 8) {
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    try { localStorage.setItem('rutc.clientId', id) } catch { /* stockage indisponible */ }
  }
  const ua = navigator.userAgent
  const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Téléphone' : 'Tablette') : 'Navigateur'
  return { clientId: id, clientName: `${kind} ${id.slice(0, 4)}` }
}
export const identity = loadIdentity()

/** Commande sans l'identité : elle est ajoutée automatiquement. */
export type OutgoingCommand = RemoteCommand extends infer C ? (C extends RemoteCommand ? Omit<C, 'clientId' | 'clientName' | 'competitionId'> : never) : never

export interface RemoteState {
  snapshot: RemoteSnapshot | null
  /** Instant (performance.now) de réception de l'instantané : sert à prolonger le décompte du minuteur. */
  receivedAt: number
  live: boolean
  error: string
  /** Envoie une commande. Même `key` : la plus récente remplace celle qui attend encore (dernier score tapé). Sans `key` : toutes partent, dans l'ordre. */
  send: (command: OutgoingCommand, key?: string) => void
}

export function useRemote(): RemoteState {
  const [snapshot, setSnapshot] = useState<RemoteSnapshot | null>(null)
  const [receivedAt, setReceivedAt] = useState(0)
  const [live, setLive] = useState(false)
  const [error, setError] = useState(token ? '' : 'Lien incomplet : scannez le QR code affiché sur l’ordinateur.')
  const competitionId = useRef('')
  const pending = useRef(new Map<string, RemoteCommand>())
  const flushing = useRef(false)
  const counter = useRef(0)

  const receive = useCallback((text: string) => {
    try {
      const parsed = JSON.parse(text) as RemoteSnapshot
      competitionId.current = parsed.competitionId
      setSnapshot(parsed); setReceivedAt(performance.now()); setError('')
    } catch { /* message illisible : ignoré */ }
  }, [])

  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    while (pending.current.size) {
      const [key, command] = pending.current.entries().next().value as [string, RemoteCommand]
      try {
        const res = await fetch('/api/command?t=' + encodeURIComponent(token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
        if (res.status === 401) { setError('Code d’accès invalide ou révoqué. Rescannez le QR code.'); pending.current.clear(); break }
        if (res.status === 503) throw new Error('bureau indisponible')
        if (!res.ok || pending.current.get(key) === command) pending.current.delete(key)
      } catch {
        setLive(false)
        await new Promise((r) => setTimeout(r, 1500)) // réseau instable : on réessaie
      }
    }
    flushing.current = false
  }, [])

  const send = useCallback((command: OutgoingCommand, key?: string) => {
    const full = { ...command, ...identity, competitionId: competitionId.current } as RemoteCommand
    pending.current.set(key ?? `#${++counter.current}`, full)
    void flush()
  }, [flush])

  useEffect(() => {
    if (!token) return
    let ws: WebSocket | null = null
    let retry = 0
    let timer: ReturnType<typeof setTimeout>
    let closed = false

    const poll = async () => {
      try {
        const res = await fetch('/api/state?t=' + encodeURIComponent(token), { cache: 'no-store' })
        if (res.status === 401) return setError('Code d’accès invalide ou révoqué. Rescannez le QR code.')
        if (res.status === 503) return setError('L’application de bureau n’est pas prête.')
        if (res.ok) receive(await res.text())
      } catch { /* hors ligne */ }
    }
    const connect = () => {
      if (closed) return
      try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?t=' + encodeURIComponent(token)) }
      catch { return reconnect() }
      ws.onopen = () => { retry = 0; setLive(true) }
      ws.onmessage = (e) => receive(String(e.data))
      ws.onclose = () => { setLive(false); reconnect() }
      ws.onerror = () => { try { ws?.close() } catch { /* déjà fermée */ } }
    }
    // Reconnexion avec attente croissante ; pendant ce temps, l'état est interrogé par HTTP.
    const reconnect = () => { if (closed) return; retry++; void poll(); timer = setTimeout(connect, Math.min(1000 * retry, 8000)) }

    connect()
    const ping = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send('ping') }, 20_000)
    const visible = () => { if (!document.hidden && ws?.readyState !== WebSocket.OPEN) { clearTimeout(timer); connect(); void poll() } }
    document.addEventListener('visibilitychange', visible)
    return () => { closed = true; clearTimeout(timer); clearInterval(ping); document.removeEventListener('visibilitychange', visible); ws?.close() }
  }, [receive])

  return { snapshot, receivedAt, live, error, send }
}
