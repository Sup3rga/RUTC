import { useEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { ImageDown, Minus, Plus } from 'lucide-react'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFileBytes } from '@/lib/database'
import { drawRoadmap } from '@/lib/roadmap/draw'
import type { CategoryRoadmap } from '@/lib/roadmap/tree'
import { slug } from '@/lib/slug'

interface Props { roadmap: CategoryRoadmap; competitionName: string; trophySrc: string; isLast: boolean }

/** Roadmap d'une catégorie dessiné dans un canvas (imprimable, exportable en PNG). */
export default function RoadmapCanvas({ roadmap, competitionName, trophySrc, isLast }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const printCanvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  // Zoom mémorisé par catégorie (reste tel quel après avoir quitté la page)
  const zoomKey = `rutc2.roadmapZoom.${roadmap.categoryId}`
  const clamp = (z: number) => Math.min(5, Math.max(0.25, Math.round(z * 100) / 100))
  const [zoom, setZoom] = useState(() => { try { const v = Number(localStorage.getItem(zoomKey)); return v > 0 ? clamp(v) : 1 } catch { return 1 } })
  const [typed, setTyped] = useState<string | null>(null) // texte en cours de saisie
  useEffect(() => { try { localStorage.setItem(zoomKey, String(zoom)) } catch { /* stockage indisponible */ } }, [zoom, zoomKey])
  const changeZoom = (delta: number) => setZoom((z) => clamp(z + delta))
  const commitTyped = () => {
    const value = parseFloat((typed ?? '').replace(',', '.'))
    if (isFinite(value) && value > 0) setZoom(clamp(value / 100))
    setTyped(null)
  }

  // Ctrl + molette sur le roadmap = zoom (le reste de l'application ne se zoome pas)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const onWheel = (e: WheelEvent) => { if (e.ctrlKey) { e.preventDefault(); changeZoom(e.deltaY < 0 ? 0.1 : -0.1) } }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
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
    const input = { title: roadmap.categoryName, subtitle: competitionName, root: roadmap.root, winnerName: roadmap.winnerName, trophy }
    const draw = () => {
      if (canvas.current) drawRoadmap(canvas.current, input)
      if (printCanvas.current) drawRoadmap(printCanvas.current, { ...input, mode: 'print' }) // version compacte, seulement à l'impression
    }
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
      <div ref={frame} data-zoomable className="overflow-auto rounded-lg border border-divider bg-white print:hidden">
        <canvas ref={canvas} aria-label={`Roadmap ${roadmap.categoryName}`} style={{ width: `${zoom * 100}%`, minWidth: `${zoom * 900}px`, height: 'auto' }} className="block" />
      </div>
      <canvas ref={printCanvas} aria-hidden className="print-exact mx-auto hidden h-auto w-auto max-h-[7.3in] max-w-full print:block" />
      <div className="no-print mt-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" isIconOnly variant="bordered" aria-label="Dézoomer" onPress={() => changeZoom(-0.25)}><Minus size={16} /></Button>
          <input aria-label="Pourcentage de zoom" inputMode="numeric" className="h-8 w-16 rounded-lg border border-divider bg-white px-2 text-center text-sm tabular-nums"
            value={typed ?? String(Math.round(zoom * 100))} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/[^\d.,]/g, ''))}
            onBlur={commitTyped} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTyped(null); e.currentTarget.blur() } }} />
          <span className="text-sm">%</span>
          <Button size="sm" isIconOnly variant="bordered" aria-label="Zoomer" onPress={() => changeZoom(0.25)}><Plus size={16} /></Button>
          <Button size="sm" variant="light" onPress={() => setZoom(1)}>100 %</Button>
          <Button size="sm" variant="bordered" startContent={<ImageDown size={16} />} onPress={exportPng}>Exporter en PNG</Button>
        </div>
      </div>
    </section>
  )
}
