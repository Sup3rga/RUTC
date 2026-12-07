import { useEffect, useState } from 'react'
import type { CompetitionData } from '@/types'
import { currentDate } from '@/lib/dates'
import { participantMatches } from '@/lib/search'
import { setPerDay, usePerDay } from '@/lib/planner'
import { nextPaint } from '@/components/common/Snackbar'
import PageTitle from '@/components/common/PageTitle'
import MatchLimits from '@/components/planning/MatchLimits'
import PlanningToolbar from '@/components/planning/PlanningToolbar'
import DisplayOptions from '@/components/planning/DisplayOptions'
import PlanningFilters, { type FilterMode } from '@/components/planning/PlanningFilters'
import PlanningTable from '@/components/planning/PlanningTable'
import PrintHeader from '@/components/common/PrintHeader'

export default function PlanningPage({ competitionData, query }: { competitionData: CompetitionData; query: string }) {
  const competitionId = competitionData.competition.id
  const maxMatchesPerDay = usePerDay(competitionId)
  const setMaxMatchesPerDay = (n: number) => setPerDay(competitionId, n)
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [selectedDay, setSelectedDay] = useState(currentDate())
  const [selectedMonth, setSelectedMonth] = useState(currentDate().slice(0, 7))
  const [printing, setPrinting] = useState(false)

  const months = [...new Set(competitionData.matches.filter((m) => m.scheduledDay).map((m) => m.scheduledDay!.slice(0, 7)))].sort()
  const person = (id: string) => competitionData.participants.find((p) => p.id === id)

  // tri par date (les matchs non planifiés en dernier), filtre jour / mois, puis recherche de participant
  const sorted = [...competitionData.matches].sort((a, b) => (a.scheduledDay || '9999').localeCompare(b.scheduledDay || '9999'))
  const rows = sorted
    .filter((m) => (filterMode === 'day' ? m.scheduledDay === selectedDay : filterMode === 'month' ? m.scheduledDay?.startsWith(selectedMonth) : true))
    .filter((m) => participantMatches(person(m.participantAId), query) || participantMatches(person(m.participantBId), query))

  // Impression : on affiche d'abord TOUTES les lignes (sans pagination), puis on imprime
  useEffect(() => {
    if (!printing) return
    void nextPaint().then(() => { window.print(); setPrinting(false) })
  }, [printing])

  return (
    <>
      <PrintHeader />
      <PageTitle>Planning des matchs</PageTitle>
      <PlanningToolbar competitionData={competitionData} maxMatchesPerDay={maxMatchesPerDay} onMaxMatchesPerDay={setMaxMatchesPerDay} onPrint={() => setPrinting(true)} />
      <MatchLimits competitionData={competitionData} />
      <DisplayOptions competitionData={competitionData} />
      <PlanningFilters mode={filterMode} onMode={setFilterMode} day={selectedDay} onDay={setSelectedDay} month={selectedMonth} onMonth={setSelectedMonth} months={months} />
      <PlanningTable competitionData={competitionData} rows={rows} resetKey={`${filterMode}|${selectedDay}|${selectedMonth}|${query}`} printMode={printing} />
    </>
  )
}
