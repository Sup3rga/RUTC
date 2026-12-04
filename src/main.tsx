import { createRoot } from 'react-dom/client'
import { HeroUIProvider } from '@heroui/react'
import '@fontsource-variable/geist'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <HeroUIProvider locale="fr-FR">
    <App />
  </HeroUIProvider>,
)
