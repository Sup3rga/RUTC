// Verrouillage de l'interface : pas de zoom de l'application, pas de menu contextuel par défaut en production.
// Zoom autorisé seulement dans un élément [data-zoomable] ; menu contextuel autorisé dans [data-allow-contextmenu].
const inside = (e: Event, selector: string) => ((e.target as HTMLElement | null)?.closest?.(selector) ?? null) !== null
const ZOOM_CODES = ['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0']
const ZOOM_KEYS = ['+', '-', '=', '_', '0', 'Add', 'Subtract']

export function lockInterface() {
  // Phase de capture sur window : passe avant tout autre écouteur (y compris le zoom natif de WebKitGTK sous Linux)
  const opts = { capture: true, passive: false } as const
  window.addEventListener('wheel', (e) => { if (e.ctrlKey && !inside(e, '[data-zoomable]')) e.preventDefault() }, opts)
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (ZOOM_CODES.includes(e.code) || ZOOM_KEYS.includes(e.key))) e.preventDefault()
  }, opts)
  window.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !inside(e, '[data-zoomable]')) e.preventDefault() }, opts)
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(name, (e) => { if (!inside(e, '[data-zoomable]')) e.preventDefault() }, opts)

  if (import.meta.env.PROD) {
    window.addEventListener('contextmenu', (e) => { if (!inside(e, '[data-allow-contextmenu]')) e.preventDefault() }, true)
  }
}
