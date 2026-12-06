import { Button } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import Section from '@/components/common/Section'

const MAX_SIDE = 600 // taille maximale (px) : garde la base légère

/** Trophée de la compétition (image PNG, transparence conservée) : affiché dans le roadmap des pools. */
export default function TrophyImage({ competitionData }: { competitionData: CompetitionData }) {
  const trophy = competitionData.trophyImage || ''

  const pick = (file?: File) => {
    if (!file) return
    if (file.type !== 'image/png') return alert('Choisissez une image au format PNG.')
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * k))
      canvas.height = Math.max(1, Math.round(image.height * k))
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/png')
      URL.revokeObjectURL(url)
      updateActiveCompetition((data) => { data.trophyImage = dataUrl })
    }
    image.onerror = () => { URL.revokeObjectURL(url); alert('Image illisible.') }
    image.src = url
  }

  return (
    <Section title="Trophée (roadmap des pools)">
      <p className="text-sm text-default-500">Image PNG affichée au centre du roadmap, au-dessus de la finale ultime (ou de la finale).</p>
      <input type="file" accept="image/png" className="text-sm" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      {trophy ? (
        <div className="grid gap-3">
          <img src={trophy} alt="Aperçu du trophée" className="max-h-48 w-fit rounded-lg border border-divider bg-slate-100 object-contain p-2" />
          <div><Button color="danger" variant="flat" onPress={() => updateActiveCompetition((data) => { data.trophyImage = '' })}>Retirer le trophée</Button></div>
        </div>
      ) : <p className="text-default-500">Aucun trophée choisi.</p>}
    </Section>
  )
}
