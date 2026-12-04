// Écran de présentation (2ᵉ fenêtre) : matchs diffusés, scores et minuteurs.
import { competitionStore, liveMatchStore, backgroundImageStore } from '@/lib/store'
import MatchBanner from '@/components/matches/MatchBanner'
import TimerSounds from '@/components/matches/TimerSounds'
import { useTick } from '@/hooks/useTick'
import { legLabel, stageDescription } from '@/lib/engine/labels'

const formatTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Circular progress bar : anneau de progression avec le temps restant au centre. */
function CircularProgress({ remainingSeconds, totalSeconds, part }: { remainingSeconds: number; totalSeconds: number; part: number }) {
  const radius = 70
  const circumference = 2 * Math.PI * radius
  const progress = totalSeconds > 0 ? Math.max(0, remainingSeconds / totalSeconds) : 0
  const offset = circumference * (1 - progress)
  const isCritical = remainingSeconds <= 10

  return (
    <div className="flex flex-col items-center justify-center mt-4 rotate-90">
      <svg width={radius * 2 + 20} height={radius * 2 + 20} className="transform -rotate-90">
        <circle cx={radius + 10} cy={radius + 10} r={radius} stroke="#eef0f6" strokeWidth="14" fill="none" />
        <circle
          cx={radius + 10}
          cy={radius + 10}
          r={radius}
          stroke={isCritical ? '#c00000' : '#c8981a'}
          strokeWidth="14"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-200"
        />
        <text
          x={radius + 10}
          y={radius + 14}
          textAnchor="middle"
          fontSize="32"
          fontWeight="semibold"
          className="tabular-nums text-navy"
          fill={isCritical ? '#c00000' : '#10162f'}
        >
          {formatTime(remainingSeconds)}
        </text>
        <text
          x={radius + 10}
          y={radius + 30}
          textAnchor="middle"
          fontSize="14"
          className="text-slate-500"
        >
          Partie {part}
        </text>
      </svg>
    </div>
  )
}

export default function PresentationPage() {
  useTick(200)
  const store = competitionStore.use()
  const live = liveMatchStore.use().matchTimers
  const { backgroundImage, headerImage } = backgroundImageStore.use()
  const competitionData = store.competitions[store.currentCompetitionId]
  const matches = Object.keys(live).map((id) => competitionData?.matches.find((m) => m.id === id)).filter(Boolean)

  return (
    <div className="min-h-screen bg-[#fffdf6] bg-cover bg-center px-[6vw] py-12 text-center text-navy" style={backgroundImage ? { backgroundImage: `url(${backgroundImage})` } : undefined}>
      <TimerSounds windowKind="presentation" />
      {headerImage && <img src={headerImage} alt="Entête" className="mx-auto mb-6 max-h-[22vh] max-w-full object-contain" />}
      <h1 className="text-[clamp(32px,4vw,56px)] font-semibold tracking-tight">{competitionData?.competition.name}</h1>
      <h3 className="mb-10 mt-2 text-xl font-medium capitalize text-slate-600">
        {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      </h3>
      {matches.length === 0 && <h2 className="mt-[20vh] text-3xl">En attente du prochain match…</h2>}

      {matches.map((m: any) => {
        const timer = live[m.id]
        const remaining = timer ? (timer.isRunning ? Math.max(0, (timer.endTime - Date.now()) / 1000) : timer.remainingSeconds) : 0
        const totalDuration = timer?.part === 2 ? 120 : 180 // durée par défaut si pas de règle
        return (
          <div key={m.id} className="my-10">
            <small className="mb-3 block text-lg text-slate-600">{stageDescription(competitionData, m.stage)}{legLabel(competitionData, m)}</small>
            <MatchBanner competitionData={competitionData} match={m} />
            <CircularProgress remainingSeconds={remaining} totalSeconds={totalDuration} part={timer?.part ?? 1} />
          </div>
        )
      })}
    </div>
  )
}
