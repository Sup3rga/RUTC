import type { ReactNode } from 'react'
import { Button } from '@heroui/react'
import { ChevronLeft, Wifi, WifiOff } from 'lucide-react'

interface Props {
  live: boolean
  title: string
  subtitle?: string
  onBack?: () => void
  /** Boutons de droite (son, valider…). */
  actions?: ReactNode
  /** Sous la barre : onglets. */
  children?: ReactNode
}

/** Barre du haut : même identité que le menu de l'application bureau (marine, anneau or et sable). */
export default function MobileHeader({ live, title, subtitle, onBack, actions, children }: Props) {
  return (
    <div className="sticky top-0 z-20">
      <header className="flex items-center gap-2 bg-navy px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
        {onBack ? (
          <Button isIconOnly size="sm" variant="light" className="text-white" aria-label="Retour à la liste" onPress={onBack}><ChevronLeft size={22} /></Button>
        ) : (
          <span className="mx-1 size-[22px] shrink-0 rounded-full border-4 border-sand shadow-[inset_0_0_0_3px_#c8981a]" />
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-base font-semibold">{title}</div>
          {subtitle && <div className="truncate text-xs text-slate-400">{subtitle}</div>}
        </div>
        <span className={live ? 'text-success' : 'text-danger'} title={live ? 'En direct' : 'Hors ligne'} aria-label={live ? 'En direct' : 'Hors ligne'}>
          {live ? <Wifi size={18} /> : <WifiOff size={18} />}
        </span>
        {actions}
      </header>
      {children}
    </div>
  )
}
