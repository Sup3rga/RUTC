// Sons du téléphone (WebAudio, aucun fichier) : bips des 10 dernières secondes et sonnerie de fin de 5 s.
const KEY = 'rutc.mobileSound'
let on = (() => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } })()
let ctx: AudioContext | null = null
let loop: ReturnType<typeof setInterval> | null = null
let stopTimer: ReturnType<typeof setTimeout> | null = null

/** À appeler dans un geste de l'utilisateur (les navigateurs refusent de produire du son avant). */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch { /* son indisponible */ }
}

function beep(freq: number, seconds: number, type: OscillatorType, volume: number) {
  if (!on || !ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.setValueAtTime(volume, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds)
  osc.connect(gain); gain.connect(ctx.destination)
  osc.start(); osc.stop(ctx.currentTime + seconds)
}

export const isSoundOn = () => on
export function setSoundOn(value: boolean) {
  on = value
  try { localStorage.setItem(KEY, value ? '1' : '0') } catch { /* stockage indisponible */ }
  if (!value) stopEndSound(); else unlockAudio()
}
export const playTick = () => beep(880, 0.15, 'sine', 0.4)
export function stopEndSound() {
  if (loop) clearInterval(loop)
  if (stopTimer) clearTimeout(stopTimer)
  loop = stopTimer = null
}
export function playEndSound() {
  stopEndSound()
  beep(220, 0.5, 'square', 0.5)
  loop = setInterval(() => beep(220, 0.5, 'square', 0.5), 700)
  stopTimer = setTimeout(stopEndSound, 5000)
}
