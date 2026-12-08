import { createRoot } from 'react-dom/client'
import { HeroUIProvider } from '@heroui/react'
import '@fontsource-variable/geist'
import './index.css'
import App from './App'
import { lockInterface } from './lib/lockdown'
import { startRemoteBridge } from './lib/remote'

lockInterface()
// Saisie à distance : uniquement dans la fenêtre principale (pas dans la fenêtre de présentation)
if (!location.hash.startsWith('#/present')) startRemoteBridge()

createRoot(document.getElementById('root')!).render(
  <HeroUIProvider locale="fr-FR">
    <App />
  </HeroUIProvider>,
)
