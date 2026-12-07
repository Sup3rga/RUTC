import { createPortal } from 'react-dom'
import type { CompetitionData, Match } from '@/types'
import { formatDate } from '@/lib/dates'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { backgroundImageStore, matchDisplaySettingsStore } from '@/lib/store'
import MatchBanner from './MatchBanner'

interface Props { competitionData: CompetitionData; startDay: string; endDay: string; mode: 'posters' | 'results' }

/** Feuilles d'impression (affiches ou résultats) pour une date ou une plage de dates. */
export default function DayResultsSheet({ competitionData, startDay, endDay, mode }: Props) {
  const { backgroundImage, headerImage } = backgroundImageStore.use()
  const displaySettings = matchDisplaySettingsStore.use()
  const matches = competitionData.matches
    .filter((m) => !!m.scheduledDay && m.scheduledDay >= startDay && m.scheduledDay <= endDay && (mode === 'posters' ? !m.isDone : m.isDone))
    .sort((a, b) => `${a.scheduledDay} ${a.scheduledTime || '11:40'}`.localeCompare(`${b.scheduledDay} ${b.scheduledTime || '11:40'}`))
  const days = [...new Set(matches.map((m) => m.scheduledDay!))]

  const content = (day: string, dayMatches: Match[]) => (
    <section key={day} className="print-day-group min-h-screen break-after-page">
      {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-5 h-auto max-h-[19vh] max-w-full object-contain" />}
      {displaySettings.showCompetitionName && <h1 className="font-[Impact,'Arial_Narrow',sans-serif] text-4xl font-semibold uppercase tracking-wide">{competitionData.competition.name}</h1>}
      <h2 className="mb-8 mt-2 font-[Impact,'Arial_Narrow',sans-serif] text-3xl font-semibold uppercase">{mode === 'posters' ? 'Planification des matchs' : 'Résultats des matchs'}</h2>
      {displaySettings.showDate && <h3 className="mb-8 text-xl font-semibold capitalize text-slate-600">{formatDate(day)}</h3>}
      <div className="mx-auto grid max-w-5xl gap-7">
        {dayMatches.map((m) => (
          <div key={m.id} className="break-inside-avoid">
            <small className="mb-2 block text-center text-base font-semibold text-slate-600">{stageDescription(competitionData, m.stage)}{legLabel(competitionData, m)}</small>
            <MatchBanner competitionData={competitionData} match={m} variant={mode === 'posters' ? 'poster' : 'result'} time={m.scheduledTime || '11:40'} />
          </div>
        ))}
      </div>
    </section>
  )

  return createPortal(
    <div id={`print-sheet-${mode}`} className={`print-sheet print-exact relative min-h-screen bg-[#f5f5f3] bg-cover bg-center px-[4vw] py-7 text-[#111]`} style={backgroundImage ? { backgroundImage: `url(${backgroundImage})` } : undefined}>
      {days.length ? days.map((day) => content(day, matches.filter((m) => m.scheduledDay === day))) : (
        <div className="py-20 text-center text-xl">Aucun {mode === 'posters' ? 'match à jouer' : 'résultat'} sur cette période.</div>
      )}
    </div>, document.body,
  )
}
