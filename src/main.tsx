import { createRoot } from 'react-dom/client'
import { HeroUIProvider } from '@heroui/react'
import '@fontsource-variable/geist'
import './index.css'
import App from './App'

// Pas de zoom de l'interface (Ctrl + molette, Ctrl + / -, pincement) sauf dans un élément [data-zoomable] (roadmap).
const zoomable = (e: Event) => (e.target as HTMLElement | null)?.closest?.('[data-zoomable]')
document.addEventListener('wheel', (e) => { if (e.ctrlKey && !zoomable(e)) e.preventDefault() }, { passive: false })
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '_', '0'].includes(e.key)) e.preventDefault() })
;['gesturestart', 'gesturechange'].forEach((name) => document.addEventListener(name, (e) => { if (!zoomable(e)) e.preventDefault() }))

// Production : le menu contextuel par défaut est désactivé, sauf dans un élément portant data-allow-contextmenu.
if (import.meta.env.PROD) {
  document.addEventListener('contextmenu', (e) => { if (!(e.target as HTMLElement | null)?.closest?.('[data-allow-contextmenu]')) e.preventDefault() })
}

createRoot(document.getElementById('root')!).render(
  <HeroUIProvider locale="fr-FR">
    <App />
  </HeroUIProvider>,
)
