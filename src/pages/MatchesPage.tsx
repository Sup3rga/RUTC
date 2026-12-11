import { useState } from 'react'
import { Button, Checkbox } from '@heroui/react'
import { MonitorPlay, Printer, Smartphone, TriangleAlert } from 'lucide-react'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import type { CompetitionData } from '@/types'
import { formatDate, currentDate } from '@/lib/dates'
import PageTitle from '@/components/common/PageTitle'
import MatchCalendar from '@/components/matches/MatchCalendar'
import MatchCard from '@/components/matches/MatchCard'
import { nextPaint } from '@/components/common/Snackbar'
import { matchDisplaySettingsStore } from '@/lib/store'
import DayResultsSheet from '@/components/matches/DayResultsSheet'
import RemoteAccessModal from '@/components/remote/RemoteAccessModal'
import FriendlyPanel from '@/components/matches/FriendlyPanel'
import { allMatches } from '@/lib/engine/friendly'

/** Ouvre la 2ᵉ fenêtre de présentation (ou un onglet si on est dans un navigateur). */
async function openPresentation() {
  try {
    // Réutilise la fenêtre existante (créer deux fois le même label provoque une erreur)
    const existing = await WebviewWindow.getByLabel('presentation')
    if (existing) { await existing.setFocus(); return }
    const win = new WebviewWindow('presentation', { url: 'index.html#/present', title: 'Présentation', width: 1280, height: 720 })
    void win.once('tauri://error', (e) => console.error('Fenêtre de présentation :', e.payload))
  } catch {
    window.open(location.origin + '/index.html#/present')
  }
}

/** Imprime les résultats du jour : on affiche la feuille « façon présentation », on imprime, puis on revient à l'appli. */
async function printMatches(mode: 'posters' | 'results') {
  const cleanup = () => document.body.classList.remove('print-matches', 'print-posters', 'print-results')
  document.body.classList.add('print-matches', mode === 'posters' ? 'print-posters' : 'print-results')
  window.addEventListener('afterprint', cleanup, { once: true })
  setTimeout(cleanup, 60_000) // secours si « afterprint » n'est jamais émis
  await nextPaint()
  window.print()
}

export default function MatchesPage({ competitionData, onGo }: { competitionData: CompetitionData; onGo: (tab: string) => void }) {
  const { startDate, endDate } = competitionData.competition
  const initial = startDate && endDate && currentDate() >= startDate && currentDate() <= endDate ? currentDate() : startDate || currentDate()
  const [selectedDay, setSelectedDay] = useState(initial)
  const [rangeEnd, setRangeEnd] = useState(initial)
  const displaySettings = matchDisplaySettingsStore.use()
  const [isRemoteOpen, setIsRemoteOpen] = useState(false)

  const matchesOfDay = allMatches(competitionData).filter((m) => m.scheduledDay === selectedDay)
  const unscheduled = competitionData.matches.filter((m) => !m.isDone && !m.scheduledDay).length

  return (
    <>
      <DayResultsSheet competitionData={competitionData} startDay={selectedDay} endDay={rangeEnd >= selectedDay ? rangeEnd : selectedDay} mode="results" />
      <DayResultsSheet competitionData={competitionData} startDay={selectedDay} endDay={rangeEnd >= selectedDay ? rangeEnd : selectedDay} mode="posters" />
      <RemoteAccessModal isOpen={isRemoteOpen} onClose={() => setIsRemoteOpen(false)} />
      <div className="print:hidden">
      <PageTitle actions={
        <>
          <Button color="primary" startContent={<MonitorPlay size={16} />} isDisabled={unscheduled > 0 || !allMatches(competitionData).length} onPress={openPresentation}>
            Ouvrir l'écran de présentation
          </Button>
          <Button startContent={<Smartphone size={16} />} variant="bordered" onPress={() => setIsRemoteOpen(true)}>Saisie mobile</Button>
          <Button startContent={<Printer size={16} />} onPress={() => printMatches('posters')}>Imprimer les affiches</Button>
          <Button startContent={<Printer size={16} />} variant="bordered" onPress={() => printMatches('results')}>Imprimer les résultats</Button>
        </>
      }>
        Matchs
      </PageTitle>

      {!competitionData.isStarted && <p className="mb-4 text-default-500">Lancez d'abord la compétition depuis l'onglet Pools.</p>}

      {/* Règle : planification obligatoire avant toute diffusion */}
      {unscheduled > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-warning-200 bg-warning-50 p-4">
          <TriangleAlert className="text-warning-600" size={20} />
          <span className="flex-1">{unscheduled} match(s) ne sont pas planifiés. La planification est obligatoire avant toute diffusion.</span>
          <Button color="warning" variant="flat" onPress={() => onGo('Planning')}>Aller au planning</Button>
        </div>
      )}

      <FriendlyPanel competitionData={competitionData} selectedDay={selectedDay} />

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-default-200 p-3">
        <span className="text-sm font-semibold">Éléments à afficher :</span>
        <Checkbox isSelected={displaySettings.showCompetitionName} onValueChange={(v) => matchDisplaySettingsStore.set((s) => { s.showCompetitionName = v })}>Nom de la compétition</Checkbox>
        <Checkbox isSelected={displaySettings.showDate} onValueChange={(v) => matchDisplaySettingsStore.set((s) => { s.showDate = v })}>Date</Checkbox>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-default-200 p-3">
        <label className="grid gap-1 text-sm">Du jour <input type="date" value={selectedDay} onChange={(e) => { setSelectedDay(e.target.value); if (rangeEnd < e.target.value) setRangeEnd(e.target.value) }} className="rounded-lg border border-default-300 bg-content1 px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Au jour <input type="date" min={selectedDay} value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} className="rounded-lg border border-default-300 bg-content1 px-3 py-2" /></label>
        <span className="text-xs text-default-500">Choisis le même jour pour une affiche quotidienne, ou une plage pour plusieurs jours.</span>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[auto_1fr]">
        <MatchCalendar value={selectedDay} onChange={(day) => { setSelectedDay(day); if (rangeEnd < day) setRangeEnd(day) }} countOnDay={matchesOfDay.length} />
        <div className="grid gap-3">
          <h2 className="text-lg font-semibold">{formatDate(selectedDay)}</h2>
          {matchesOfDay.length === 0 && <p className="text-default-500">Aucun match prévu ce jour.</p>}
          {matchesOfDay.map((m) => <MatchCard key={m.id} competitionData={competitionData} match={m} />)}
        </div>
      </div>
      </div>
    </>
  )
}
