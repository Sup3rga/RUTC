import { Button } from '@heroui/react'
import { Printer } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { buildRoadmaps } from '@/lib/roadmap/tree'
import { useState } from 'react'
import SimpleSelect from '@/components/common/SimpleSelect'
import TrophyImage from '@/components/competitions/TrophyImage'
import RoadmapCanvas from '@/components/pools/RoadmapCanvas'

/** Onglet « Visualisation » : un roadmap par catégorie, des pools de départ jusqu'à la finale ultime. */
export default function PoolsVisualization({ competitionData }: { competitionData: CompetitionData }) {
  const { roadmaps, previewPools } = buildRoadmaps(competitionData)
  const [paper, setPaper] = useState('letter')

  if (!roadmaps.length) {
    return <p className="text-default-500">Rien à visualiser : ajoutez des participants admis, définissez les catégories et renseignez le label de chaque participant.</p>
  }

  return (
    <>
      {/* Impression en paysage, une catégorie par page */}
      <style>{`@media print { @page { size: ${paper === 'legal' ? '14in 8.5in' : '11in 8.5in'}; margin: 0.4in } }`}</style>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <SimpleSelect className="w-56" label="Papier (impression)" value={paper} onChange={setPaper}
          options={[{ value: 'letter', label: 'Letter 8,5 × 11 po' }, { value: 'legal', label: 'Legal 8,5 × 14 po' }]} />
        <Button variant="bordered" startContent={<Printer size={16} />} onPress={() => window.print()}>Imprimer / PDF</Button>
        {previewPools && <span className="text-sm text-warning-600">Aperçu : les pools ne sont pas encore générés (onglet Organisation).</span>}
        <span className="text-sm text-default-500">Ctrl + molette ou boutons : zoom du roadmap.</span>
      </div>
      <div className="no-print"><TrophyImage competitionData={competitionData} /></div>
      {roadmaps.map((roadmap, i) => (
        <RoadmapCanvas key={roadmap.categoryId} roadmap={roadmap} competitionName={competitionData.competition.name}
          trophySrc={competitionData.trophyImage || ''} isLast={i === roadmaps.length - 1} />
      ))}
    </>
  )
}
