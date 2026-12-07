import { Button } from '@heroui/react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import Section from '@/components/common/Section'
import { imageFileToPng } from '@/lib/image'

const MAX_SIDE = 600 // taille maximale (px) : garde la base légère

/** Trophée de la compétition (image PNG, transparence conservée) : affiché dans le roadmap des pools. */
export default function TrophyImage({ competitionData }: { competitionData: CompetitionData }) {
  const trophy = competitionData.trophyImage || ''

  const pick = async (file?: File) => {
    if (!file) return
    try {
      const dataUrl = await imageFileToPng(file, MAX_SIDE)
      updateActiveCompetition((data) => { data.trophyImage = dataUrl })
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Image illisible.')
    }
  }

  return (
    <Section title="Trophée (roadmap des pools)">
      <p className="text-sm text-default-500">Image affichée au centre du roadmap, au-dessus de la finale ultime (ou de la finale).</p>
      <input type="file" accept="image/*" className="text-sm" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {trophy ? (
        <div className="grid gap-3">
          <img src={trophy} alt="Aperçu du trophée" className="max-h-48 w-fit rounded-lg border border-divider bg-slate-100 object-contain p-2" />
          <div><Button color="danger" variant="flat" onPress={() => updateActiveCompetition((data) => { data.trophyImage = '' })}>Retirer le trophée</Button></div>
        </div>
      ) : <p className="text-default-500">Aucun trophée choisi.</p>}
    </Section>
  )
}
