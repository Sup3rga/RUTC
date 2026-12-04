import { Spinner } from '@heroui/react'

/** Petit message flottant avec loader (pendant une opération longue). */
export default function Snackbar({ open, text }: { open: boolean; text: string }) {
  if (!open) return null
  return (
    <div role="status" className="no-print fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-full bg-navy px-5 py-3 text-sm text-white shadow-xl">
      <Spinner size="sm" color="white" />
      {text}
    </div>
  )
}

/** Attend que le navigateur ait réellement affiché l'état courant (2 images). */
export const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
