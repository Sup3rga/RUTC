import { useEffect, useSyncExternalStore } from 'react'
import { emit as emitToWindows, listen } from '@tauri-apps/api/event'
import type { AppState } from '@/types'
import { dbLoadAll, dbSaveCompetitionData, dbDeleteCompetition } from '@/lib/database'
import * as Factory from '@/lib/factory'

/* ------------------------------------------------------------------ */
/*  Magasin de données persistant (SQLite côté Rust + cache mémoire)   */
/*                                                                    */
/*  - set() modifie le cache, met à jour l'écran tout de suite, puis   */
/*    enregistre en base ce qui a changé (file d'attente = ordre sûr). */
/*  - Les deux fenêtres (principale + présentation) se resynchronisent */
/*    via un évènement Tauri.                                          */
/* ------------------------------------------------------------------ */

const ACTIVE_KEY = 'rutc.active_competition'
const SYNC_EVENT = 'rutc:data-changed'
const WINDOW_ID = Math.random().toString(36).slice(2)

let cache: AppState = { currentCompetitionId: '', competitions: {} }
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

/* ---------------------------- état du chargement ---------------------------- */

type Status = { ready: boolean; error: string }
let status: Status = { ready: false, error: '' }
const statusListeners = new Set<() => void>()
const setStatus = (s: Status) => { status = s; statusListeners.forEach((f) => f()) }

/** Pour afficher « chargement » / erreur au démarrage. */
export function useDbStatus(): Status {
  return useSyncExternalStore((cb) => { statusListeners.add(cb); return () => statusListeners.delete(cb) }, () => status)
}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

/* ---------------------------- chargement ---------------------------- */

/** Dernier JSON enregistré par compétition (sert à détecter ce qui a changé). */
const lastSaved = new Map<string, string>()

async function fetchAll() {
  const list = await dbLoadAll()
  const competitions: AppState['competitions'] = {}
  lastSaved.clear()
  for (const data of list) {
    competitions[data.competition.id] = data
    lastSaved.set(data.competition.id, JSON.stringify(data))
  }
  const wanted = [cache.currentCompetitionId, localStorage.getItem(ACTIVE_KEY) || '']
  const current = wanted.find((id) => id && competitions[id]) || Object.keys(competitions)[0] || ''
  cache = { currentCompetitionId: current, competitions }
  notify()
}

let loading: Promise<void> | null = null

/** Charge la base une seule fois ; en cas d'échec, l'erreur est affichée et un nouvel essai reste possible. */
function ensureLoaded(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      try {
        await fetchAll()
        setStatus({ ready: true, error: '' })
      } catch (e) {
        loading = null
        setStatus({ ready: false, error: errorMessage(e) })
        console.error('Chargement SQLite impossible :', e)
        return
      }
      // Resynchronisation avec l'autre fenêtre (une seule écoute par fenêtre)
      let timer: ReturnType<typeof setTimeout> | undefined
      listen<{ source: string }>(SYNC_EVENT, (event) => {
        if (event.payload?.source === WINDOW_ID) return
        clearTimeout(timer)
        timer = setTimeout(() => { void fetchAll().catch((err) => console.error(err)) }, 80)
      }).catch(() => {})
    })()
  }
  return loading
}

/* ---------------------------- enregistrement ---------------------------- */

let saveQueue: Promise<void> = Promise.resolve()

/** Enregistre en base les compétitions modifiées depuis le dernier enregistrement. */
function persistChanges(): Promise<void> {
  localStorage.setItem(ACTIVE_KEY, cache.currentCompetitionId)

  const jobs: { id: string; json: string }[] = []
  for (const [id, data] of Object.entries(cache.competitions)) {
    const json = JSON.stringify(data)
    if (lastSaved.get(id) !== json) { lastSaved.set(id, json); jobs.push({ id, json }) }
  }
  if (!jobs.length) return saveQueue

  saveQueue = saveQueue.then(async () => {
    let saved = false
    for (const job of jobs) {
      try {
        await dbSaveCompetitionData(JSON.parse(job.json))
        saved = true
      } catch (e) {
        lastSaved.delete(job.id) // sera retenté à la prochaine modification
        console.error('Enregistrement SQLite impossible :', e)
        alert(`Échec de l'enregistrement : ${errorMessage(e)}`)
      }
    }
    if (saved) emitToWindows(SYNC_EVENT, { source: WINDOW_ID }).catch(() => {})
  })
  return saveQueue
}

/* ---------------------------- API publique ---------------------------- */

export const competitionStore = {
  get: () => cache,

  /** Écoute les changements hors React (ex. : diffusion vers les téléphones). Retourne la fonction de désabonnement. */
  subscribe: (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback) } },

  use: (): AppState => {
    useEffect(() => { void ensureLoaded() }, [])
    return useSyncExternalStore(
      (callback) => { listeners.add(callback); return () => listeners.delete(callback) },
      () => cache,
    )
  },

  /** Applique la modification, met l'écran à jour immédiatement, puis enregistre en base. */
  set: (mutate: (state: AppState) => void): Promise<void> => {
    mutate(cache)
    cache = { ...cache }
    notify()
    return persistChanges()
  },

  /** Recharge tout depuis SQLite (après un import, par exemple). */
  async reload() {
    await saveQueue
    await fetchAll()
  },

  /** Change la compétition active. */
  setActive(id: string) {
    return competitionStore.set((s) => { s.currentCompetitionId = id })
  },

  /** Supprime une compétition (base + cache). Aucune relance de l'application. */
  async remove(id: string) {
    await saveQueue // évite qu'un enregistrement en attente « ressuscite » la compétition
    await dbDeleteCompetition(id)
    lastSaved.delete(id)
    const { [id]: _removed, ...rest } = cache.competitions
    const current = cache.currentCompetitionId === id ? Object.keys(rest)[0] || '' : cache.currentCompetitionId
    cache = { currentCompetitionId: current, competitions: rest }
    localStorage.setItem(ACTIVE_KEY, current)
    notify()
    emitToWindows(SYNC_EVENT, { source: WINDOW_ID }).catch(() => {})
  },
}

/* ------------------------------------------------------------------ */
/*  Magasins de session (localStorage : minuteurs, images de fond)     */
/*  Synchronisés entre fenêtres grâce à l'évènement « storage ».       */
/* ------------------------------------------------------------------ */

export function createSessionStore<T extends object>(key: string, init: T) {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? { ...init, ...JSON.parse(raw) } : init
    } catch {
      return init // JSON corrompu : on repart des valeurs par défaut
    }
  }
  let value: T = read()
  const subs = new Set<() => void>()
  const fire = () => subs.forEach((f) => f())

  window.addEventListener('storage', (e) => {
    if (e.key === key) { value = read(); fire() }
  })

  return {
    get: () => value,
    /** Écoute les changements hors React. Retourne la fonction de désabonnement. */
    subscribe: (callback: () => void) => { subs.add(callback); return () => { subs.delete(callback) } },
    use: () =>
      useSyncExternalStore(
        (f) => { subs.add(f); return () => subs.delete(f) },
        () => value,
      ),
    set: (mutate: (x: T) => void) => {
      mutate(value)
      value = { ...value }
      try {
        localStorage.setItem(key, JSON.stringify(value))
      } catch (e) {
        console.error('Écriture localStorage impossible (image trop lourde ?)', e)
        alert("Impossible d'enregistrer : l'image est probablement trop lourde.")
      }
      fire()
    },
  }
}

// Le minuteur : lui seul reste en localStorage (état éphémère partagé avec la fenêtre de présentation)
export const liveMatchStore = createSessionStore<{ matchTimers: Record<string, any> }>('rutc2.live', { matchTimers: {} })
export const backgroundImageStore = createSessionStore<{ backgroundImage: string; headerImage: string }>('rutc2.bg', { backgroundImage: '', headerImage: '' })

// Options communes à l'écran de présentation et aux impressions des matchs.
export const matchDisplaySettingsStore = createSessionStore<{ showCompetitionName: boolean; showDate: boolean }>(
  'rutc2.matchDisplaySettings',
  { showCompetitionName: true, showDate: true },
)

// La compétition active suit aussi les changements faits dans l'autre fenêtre
window.addEventListener('storage', (e) => {
  if (e.key === ACTIVE_KEY && e.newValue && e.newValue !== cache.currentCompetitionId && cache.competitions[e.newValue]) {
    cache = { ...cache, currentCompetitionId: e.newValue }
    notify()
  }
})

/** Modifie la compétition active et persiste dans SQLite. */
export const updateActiveCompetition = (mutate: (data: import('@/types').CompetitionData) => void) => {
  competitionStore.set((s) => {
    const active = s.competitions[s.currentCompetitionId]
    if (active) mutate(active)
  })
}

/** Annule le lancement d'une compétition si aucun match n'est encore joué. */
export const cancelCompetitionLaunch = (competitionId: string): boolean => {
  const state = competitionStore.get()
  const data = state.competitions[competitionId]
  if (!data) return false
  const result = Factory.cancelCompetitionLaunch(data)
  if (result) {
    competitionStore.set((s) => {
      s.competitions[competitionId] = data
    })
  }
  return result
}
