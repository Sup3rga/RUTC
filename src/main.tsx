import { createRoot } from 'react-dom/client'
import { HeroUIProvider } from '@heroui/react'
import '@fontsource-variable/geist'
import './index.css'
import App from './App'
import { lockInterface } from './lib/lockdown'

lockInterface()

createRoot(document.getElementById('root')!).render(
  <HeroUIProvider locale="fr-FR">
    <App />
  </HeroUIProvider>,
)
