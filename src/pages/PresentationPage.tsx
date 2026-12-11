// Écran de présentation : affiche le match en cours avec le score et le minuteur numérique.
import { competitionStore, liveMatchStore, backgroundImageStore, matchDisplaySettingsStore } from '@/lib/store'
import MatchBanner from '@/components/matches/MatchBanner'
import TimerSounds from '@/components/matches/TimerSounds'
import { useTick } from '@/hooks/useTick'
import { legLabel, stageDescription } from '@/lib/engine/labels'
import { findAnyMatch } from '@/lib/engine/friendly'

const formatTime = (seconds: number) => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`

export default function PresentationPage() {
  useTick(200)
  const store = competitionStore.use()
  const live = liveMatchStore.use().matchTimers
  const { backgroundImage, headerImage } = backgroundImageStore.use()
  const displaySettings = matchDisplaySettingsStore.use()
  const competitionData = store.competitions[store.currentCompetitionId]
  const matches = Object.keys(live).map((id) => findAnyMatch(competitionData, id)).filter(Boolean)

  return (
    <div className="min-h-screen bg-[#f5f5f3] bg-cover bg-center px-[5vw] py-8 text-center text-[#111]" style={backgroundImage ? { backgroundImage: `url(${backgroundImage})` } : undefined}>
      <TimerSounds windowKind="presentation" />
      {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-5 max-h-[18vh] max-w-full object-contain" />}
      {displaySettings.showCompetitionName && <h1 className="font-[Impact,'Arial_Narrow',sans-serif] text-[clamp(30px,4vw,54px)] font-semibold uppercase tracking-wide">{competitionData?.competition.name}</h1>}
      {displaySettings.showDate && <h3 className="mb-8 mt-2 text-lg font-semibold capitalize text-slate-600">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h3>}
      {matches.length === 0 && <h2 className="mt-[18vh] text-3xl">En attente du prochain match…</h2>}

      {matches.map((m: any) => {
        const timer = live[m.id]
        const remaining = timer ? (timer.isRunning ? Math.max(0, (timer.endTime - Date.now()) / 1000) : timer.remainingSeconds) : 0
        return (
          <div key={m.id} className="mx-auto my-12 max-w-6xl">
            <small className="mb-4 block text-base font-semibold text-slate-600">{stageDescription(competitionData, m.stage)}{legLabel(competitionData, m)}</small>
            <MatchBanner competitionData={competitionData} match={m} variant="result" timer={formatTime(remaining)} />
            <p className="mt-3 text-sm font-semibold uppercase tracking-wider text-slate-500">Partie {timer?.part ?? 1}</p>
          </div>
        )
      })}
    </div>
  )
}
