// Point d'entrée de la saisie mobile (servie par le serveur de saisie à distance, ouverte dans le navigateur du téléphone).
import { createRoot } from 'react-dom/client'
import { HeroUIProvider } from '@heroui/react'
import '@fontsource-variable/geist'
import '../index.css'
import ConfirmHost from '@/components/common/ConfirmHost'
import MobileApp from './MobileApp'

createRoot(document.getElementById('root')!).render(
  <HeroUIProvider locale="fr-FR">
    <MobileApp />
    <ConfirmHost />
  </HeroUIProvider>,
)
