import { backgroundImageStore } from '@/lib/store'

/** Image d'entête visible uniquement à l'impression (planning, pools). */
export default function PrintHeader() {
  const { headerImage } = backgroundImageStore.use()
  if (!headerImage) return null
  return (
    <div className="print-exact mb-6 hidden text-center print:block">
      <img src={headerImage} alt="Entête" className="mx-auto h-auto max-w-full" />
    </div>
  )
}
