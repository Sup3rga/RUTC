import { useEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { ImageDown } from 'lucide-react'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFileBytes } from '@/lib/database'
import { drawRoadmap } from '@/lib/roadmap/draw'
import type { CategoryRoadmap } from '@/lib/roadmap/tree'
import { slug } from '@/lib/slug'

interface Props { roadmap: CategoryRoadmap; competitionName: string; trophySrc: string; isLast: boolean }

/** Roadmap d'une catégorie dessiné dans un canvas (imprimable, exportable en PNG). */
export default function RoadmapCanvas({ roadmap, competitionName, trophySrc, isLast }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [trophy, setTrophy] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    if (!trophySrc) { setTrophy(null); return }
    const image = new Image()
    image.onload = () => setTrophy(image)
    image.onerror = () => setTrophy(null)
    image.src = trophySrc
  }, [trophySrc])

  // Le dessin est refait quand le contenu du roadmap ou le trophée change.
  const signature = JSON.stringify(roadmap)
  useEffect(() => {
    const draw = () => { if (canvas.current) drawRoadmap(canvas.current, { title: roadmap.categoryName, subtitle: competitionName, root: roadmap.root, winnerName: roadmap.winnerName, trophy }) }
    draw()
    void document.fonts?.ready.then(draw) // redessine quand la police est chargée
  }, [signature, trophy, competitionName])

  const exportPng = async () => {
    if (!canvas.current) return
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.current!.toBlob(resolve, 'image/png'))
      if (!blob) return alert('Export impossible.')
      const path = await save({ defaultPath: `roadmap-${slug(roadmap.categoryName)}.png`, filters: [{ name: 'Image PNG', extensions: ['png'] }] })
      if (path) await writeFileBytes(path, new Uint8Array(await blob.arrayBuffer()))
    } catch (e) { alert(`Export impossible : ${e instanceof Error ? e.message : e}`) }
  }

  return (
    <section className={`mb-8 break-inside-avoid ${isLast ? '' : 'print:break-after-page'}`}>
      <div className="overflow-x-auto rounded-lg border border-divider bg-white print:overflow-visible print:rounded-none print:border-0">
        <canvas ref={canvas} aria-label={`Roadmap ${roadmap.categoryName}`} className="print-exact block h-auto w-full min-w-[900px] print:mx-auto print:min-w-0 print:w-auto print:max-h-[180mm] print:max-w-full" />
      </div>
      <div className="no-print mt-2">
        <Button size="sm" variant="bordered" startContent={<ImageDown size={16} />} onPress={exportPng}>Exporter en PNG</Button>
      </div>
    </section>
  )
}
