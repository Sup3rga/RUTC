import { useState } from 'react'
import { Button } from '@heroui/react'
import { MonitorPlay, Printer, TriangleAlert } from 'lucide-react'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import type { CompetitionData } from '@/types'
import { formatDate, currentDate } from '@/lib/dates'
import PageTitle from '@/components/common/PageTitle'
import MatchCalendar from '@/components/matches/MatchCalendar'
import MatchCard from '@/components/matches/MatchCard'
import { nextPaint } from '@/components/common/Snackbar'
import DayResultsSheet from '@/components/matches/DayResultsSheet'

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
async function printDayResults() {
  const cleanup = () => document.body.classList.remove('print-day')
  document.body.classList.add('print-day')
  window.addEventListener('afterprint', cleanup, { once: true })
  setTimeout(cleanup, 60_000) // secours si « afterprint » n'est jamais émis
  await nextPaint()
  window.print()
}

export default function MatchesPage({ competitionData, onGo }: { competitionData: CompetitionData; onGo: (tab: string) => void }) {
  const { startDate, endDate } = competitionData.competition
  const initial = startDate && endDate && currentDate() >= startDate && currentDate() <= endDate ? currentDate() : startDate || currentDate()
  const [selectedDay, setSelectedDay] = useState(initial)

  const matchesOfDay = competitionData.matches.filter((m) => m.scheduledDay === selectedDay)
  const unscheduled = competitionData.matches.filter((m) => !m.isDone && !m.scheduledDay).length

  return (
    <>
      <DayResultsSheet competitionData={competitionData} day={selectedDay} />
      <div className="print:hidden">
      <PageTitle actions={
        <>
          <Button color="primary" startContent={<MonitorPlay size={16} />} isDisabled={unscheduled > 0 || !competitionData.matches.length} onPress={openPresentation}>
            Ouvrir l'écran de présentation
          </Button>
          <Button startContent={<Printer size={16} />} onPress={printDayResults}>
            Imprimer les résultats du jour
          </Button>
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

      <div className="grid items-start gap-6 lg:grid-cols-[auto_1fr]">
        <MatchCalendar value={selectedDay} onChange={setSelectedDay} countOnDay={matchesOfDay.length} />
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
