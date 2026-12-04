import { createPortal } from 'react-dom'
import type { CompetitionData } from '@/types'
import { formatDate } from '@/lib/dates'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { backgroundImageStore } from '@/lib/store'
import MatchBanner from './MatchBanner'

/**
 * Résultats d'un jour, mis en page comme l'écran de présentation (image d'entête + image de fond).
 * Invisible à l'écran ; n'apparaît qu'à l'impression (`window.print()`).
 */
export default function DayResultsSheet({ competitionData, day }: { competitionData: CompetitionData; day: string }) {
  const { backgroundImage, headerImage } = backgroundImageStore.use()
  const matches = competitionData.matches.filter((m) => m.scheduledDay === day)

  return createPortal(
    <div id="print-sheet" className="print-exact relative bg-[#fffdf6] text-center text-navy">
      {/* Fond fixé à la page : il se répète sur chaque feuille imprimée */}
      {backgroundImage && <div className="print-exact fixed inset-0 z-0 bg-cover bg-center" style={{ backgroundImage: `url(${backgroundImage})` }} />}
      <div className="relative z-10 px-[4vw] py-6">
        {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-6 h-auto max-h-[22vh] max-w-full object-contain" />}
        <h1 className="text-4xl font-semibold tracking-tight">{competitionData.competition.name}</h1>
        <h3 className="mb-8 mt-2 text-xl font-medium capitalize text-slate-600">Résultats du jour — {formatDate(day)}</h3>
        {matches.length === 0 && <p className="py-16 text-xl text-slate-600">Aucun match prévu ce jour.</p>}
        {matches.map((m) => (
          <div key={m.id} className="my-8 break-inside-avoid">
            <small className="mb-3 block text-lg text-slate-600">{stageDescription(competitionData, m.stage)}{legLabel(competitionData, m)}</small>
            <MatchBanner competitionData={competitionData} match={m} />
            <p className={`mt-2 text-base font-semibold ${m.isDone ? 'text-[#0b8a43]' : 'text-slate-500'}`}>{m.isDone ? 'Match terminé' : 'Match à jouer'}</p>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}
