// Sons du minuteur : bips de fin (10 dernières secondes) et sonnerie en boucle (temps écoulé).
// Les sons « intégrés » sont synthétisés ici (aucun fichier à fournir) ; on peut aussi importer ses propres fichiers.
import { createSessionStore } from '@/lib/store'

export type Preset = 'bip' | 'tic' | 'cloche' | 'buzzer' | 'sirene' | 'custom'
export interface SoundSlot { preset: Preset; custom: string; customName: string }
export interface SoundConfig {
  enabled: boolean
  playOn: 'presentation' | 'main' | 'both'
  volume: number // 0 à 1
  tick: SoundSlot // chaque seconde pendant les 10 dernières secondes
  end: SoundSlot // en boucle pendant 5 s quand le temps est écoulé
}

export const soundConfigStore = createSessionStore<SoundConfig>('rutc2.sound', {
  enabled: true,
  playOn: 'presentation',
  volume: 0.8,
  tick: { preset: 'bip', custom: '', customName: '' },
  end: { preset: 'buzzer', custom: '', customName: '' },
})

/** État partagé entre fenêtres : arrêt demandé / sonnerie en cours. */
export const soundControlStore = createSessionStore<{ stopAt: number; playingUntil: number }>('rutc2.soundctl', { stopAt: 0, playingUntil: 0 })

export const END_SECONDS = 5

/* ------------------------- synthèse WAV ------------------------- */

const RATE = 22050

function wavUrl(samples: Float32Array): string {
  const n = samples.length
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const tag = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  tag(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

/** `shape(t)` renvoie un échantillon pour t secondes ; `total` = durée du fichier (le reste est du silence). */
function synth(total: number, shape: (t: number) => number): string {
  const out = new Float32Array(Math.floor(total * RATE))
  for (let i = 0; i < out.length; i++) out[i] = shape(i / RATE)
  return wavUrl(out)
}

const sine = (f: number, t: number) => Math.sin(2 * Math.PI * f * t)
const square = (f: number, t: number) => (sine(f, t) >= 0 ? 1 : -1)

const builders: Record<Exclude<Preset, 'custom'>, () => string> = {
  bip: () => synth(0.3, (t) => (t < 0.15 ? sine(880, t) * Math.exp(-t * 8) : 0)),
  tic: () => synth(0.2, (t) => (t < 0.05 ? sine(1500, t) * Math.exp(-t * 60) : 0)),
  cloche: () => synth(1.2, (t) => (sine(660, t) + 0.5 * sine(1320, t) + 0.25 * sine(1980, t)) * Math.exp(-t * 4) * 0.6),
  buzzer: () => synth(0.8, (t) => (t < 0.6 ? square(220, t) * 0.5 : 0)),
  // fréquence qui monte de 600 à 900 Hz puis redescend, en 1 s (phase = intégrale de la fréquence)
  sirene: () => synth(1, (t) => 0.6 * Math.sin(2 * Math.PI * (750 * t - (150 / (2 * Math.PI)) * Math.sin(2 * Math.PI * t)))),
}

const cache = new Map<string, string>()
const sourceOf = (slot: SoundSlot) => {
  if (slot.preset === 'custom' && slot.custom) return slot.custom
  const key = slot.preset === 'custom' ? 'bip' : slot.preset
  if (!cache.has(key)) cache.set(key, builders[key as Exclude<Preset, 'custom'>]())
  return cache.get(key)!
}

/* ------------------------- lecture ------------------------- */

let endAudio: HTMLAudioElement | null = null
let endTimer: ReturnType<typeof setTimeout> | undefined

/** Lecture refusée par le navigateur (aucun geste de l'utilisateur dans cette fenêtre) : on garde de quoi rejouer au prochain geste. */
let blockedEnd: { cfg: SoundConfig; until: number } | null = null
let unlocked = false

/**
 * « Débloque » l'audio de CETTE fenêtre au premier geste (clic, touche, toucher). Indispensable pour la fenêtre de présentation
 * et pour un minuteur lancé depuis un téléphone / un poste (aucun clic sur le bureau : le navigateur refuse sinon tout son).
 * Si une sonnerie de fin a été refusée entre-temps et dure encore, elle est relancée.
 */
export function installAudioUnlock(): () => void {
  const events = ['pointerdown', 'mousedown', 'keydown', 'touchstart'] as const
  const unlock = () => {
    const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=')
    a.volume = 0
    a.play().then(() => {
      unlocked = true
      events.forEach((e) => window.removeEventListener(e, unlock, true))
      if (blockedEnd && Date.now() < blockedEnd.until) playEnd(blockedEnd.cfg)
      blockedEnd = null
    }).catch(() => { /* on réessaiera au geste suivant */ })
  }
  events.forEach((e) => window.addEventListener(e, unlock, true))
  return () => events.forEach((e) => window.removeEventListener(e, unlock, true))
}

export function playTick(cfg: SoundConfig) {
  const a = new Audio(sourceOf(cfg.tick))
  a.volume = cfg.volume
  void a.play().catch((e) => console.warn('Son bloqué :', e))
}

/** Sonnerie en boucle pendant END_SECONDS secondes (ou jusqu'à stopEnd). */
export function playEnd(cfg: SoundConfig) {
  stopEnd()
  const a = new Audio(sourceOf(cfg.end))
  a.loop = true
  a.volume = cfg.volume
  endAudio = a
  void a.play().catch((e) => {
    console.warn('Son bloqué :', e)
    if (!unlocked) blockedEnd = { cfg, until: Date.now() + END_SECONDS * 1000 }
  })
  endTimer = setTimeout(stopEnd, END_SECONDS * 1000)
  soundControlStore.set((c) => { c.playingUntil = Date.now() + END_SECONDS * 1000 })
}

/** Coupe la sonnerie de CETTE fenêtre. */
export function stopEnd() {
  blockedEnd = null
  clearTimeout(endTimer)
  if (endAudio) { endAudio.pause(); endAudio = null }
}

/** Coupe la sonnerie dans toutes les fenêtres. */
export function stopAllSounds() {
  stopEnd()
  soundControlStore.set((c) => { c.stopAt = Date.now(); c.playingUntil = 0 })
}
