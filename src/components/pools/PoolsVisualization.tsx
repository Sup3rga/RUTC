import { Button } from '@heroui/react'
import { Printer } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { buildRoadmaps } from '@/lib/roadmap/tree'
import RoadmapCanvas from '@/components/pools/RoadmapCanvas'

/** Onglet « Visualisation » : un roadmap par catégorie, des pools de départ jusqu'à la finale ultime. */
export default function PoolsVisualization({ competitionData }: { competitionData: CompetitionData }) {
  const { roadmaps, previewPools } = buildRoadmaps(competitionData)

  if (!roadmaps.length) {
    return <p className="text-default-500">Rien à visualiser : ajoutez des participants admis, définissez les catégories et renseignez le label de chaque participant.</p>
  }

  return (
    <>
      {/* Impression en paysage, une catégorie par page */}
      <style>{'@media print { @page { size: landscape; margin: 8mm } }'}</style>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <Button variant="bordered" startContent={<Printer size={16} />} onPress={() => window.print()}>Imprimer / PDF</Button>
        {previewPools && <span className="text-sm text-warning-600">Aperçu : les pools ne sont pas encore générés (onglet Organisation).</span>}
        <span className="text-sm text-default-500">Les étapes à venir sont des emplacements, remplacés par les participants au fil de la compétition.</span>
      </div>
      {roadmaps.map((roadmap, i) => (
        <RoadmapCanvas key={roadmap.categoryId} roadmap={roadmap} competitionName={competitionData.competition.name}
          trophySrc={competitionData.trophyImage || ''} isLast={i === roadmaps.length - 1} />
      ))}
    </>
  )
}
