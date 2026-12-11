import { createPortal } from 'react-dom'
import type { CompetitionData, Match } from '@/types'
import { formatDate } from '@/lib/dates'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { backgroundImageStore, matchDisplaySettingsStore } from '@/lib/store'
import { allMatches } from '@/lib/engine/friendly'
import MatchBanner from './MatchBanner'

interface Props { competitionData: CompetitionData; startDay: string; endDay: string; mode: 'posters' | 'results' }

/** Feuilles d'impression (affiches ou résultats) pour une date ou une plage de dates. */
export default function DayResultsSheet({ competitionData, startDay, endDay, mode }: Props) {
  const { backgroundImage, headerImage } = backgroundImageStore.use()
  const displaySettings = matchDisplaySettingsStore.use()
  const matches = allMatches(competitionData)
    .filter((m) => !!m.scheduledDay && m.scheduledDay >= startDay && m.scheduledDay <= endDay && (mode === 'posters' ? !m.isDone : m.isDone))
    .sort((a, b) => `${a.scheduledDay} ${a.scheduledTime || '11:40'}`.localeCompare(`${b.scheduledDay} ${b.scheduledTime || '11:40'}`))
  const days = [...new Set(matches.map((m) => m.scheduledDay!))]

  const matchCards = (dayMatches: Match[]) => (
    <div className="mx-auto grid max-w-5xl gap-7">
      {dayMatches.map((m) => (
        <div key={m.id} className="break-inside-avoid">
          <small className="mb-2 block text-center text-base font-semibold text-slate-600">{stageDescription(competitionData, m.stage)}{legLabel(competitionData, m)}</small>
          <MatchBanner competitionData={competitionData} match={m} variant={mode === 'posters' ? 'poster' : 'result'} time={m.scheduledTime || '11:40'} />
        </div>
      ))}
    </div>
  )

  // Les affiches forment une seule feuille continue : l'en-tête et le titre
  // n'apparaissent qu'une fois, même lorsque plusieurs journées sont choisies.
  const postersContent = (
    <section className="print-poster-sheet">
      {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-5 h-auto max-h-[19vh] max-w-full object-contain" />}
      {displaySettings.showCompetitionName && <h1 className="font-[Impact,'Arial_Narrow',sans-serif] text-4xl font-semibold uppercase tracking-wide">{competitionData.competition.name}</h1>}
      <h2 className="mb-8 mt-2 font-[Impact,'Arial_Narrow',sans-serif] text-3xl font-semibold uppercase">Planification des matchs</h2>
      {days.length ? days.map((day) => (
        <div key={day} className="mb-8">
          {displaySettings.showDate && <h3 className="mb-5 mt-2 text-xl font-semibold capitalize text-slate-600">{formatDate(day)}</h3>}
          {matchCards(matches.filter((m) => m.scheduledDay === day))}
        </div>
      )) : <div className="py-20 text-center text-xl">Aucun match à jouer sur cette période.</div>}
    </section>
  )

  const resultsContent = days.length ? days.map((day) => (
    <section key={day} className="print-day-group min-h-screen break-after-page">
      {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-5 h-auto max-h-[19vh] max-w-full object-contain" />}
      {displaySettings.showCompetitionName && <h1 className="font-[Impact,'Arial_Narrow',sans-serif] text-4xl font-semibold uppercase tracking-wide">{competitionData.competition.name}</h1>}
      <h2 className="mb-8 mt-2 font-[Impact,'Arial_Narrow',sans-serif] text-3xl font-semibold uppercase">Résultats des matchs</h2>
      {displaySettings.showDate && <h3 className="mb-8 text-xl font-semibold capitalize text-slate-600">{formatDate(day)}</h3>}
      {matchCards(matches.filter((m) => m.scheduledDay === day))}
    </section>
  )) : (
    <div className="py-20 text-center text-xl">Aucun résultat sur cette période.</div>
  )

  return createPortal(
    <div id={`print-sheet-${mode}`} className="print-sheet print-exact relative min-h-screen bg-[#f5f5f3] bg-cover bg-center px-[4vw] py-7 text-[#111]" style={backgroundImage ? { backgroundImage: `url(${backgroundImage})` } : undefined}>
      {mode === 'posters' ? postersContent : resultsContent}
    </div>, document.body,
  )
}
