import { useState } from 'react'
import { competitionStore, useDbStatus } from '@/lib/store'
import { getAuth, setAuth } from '@/lib/database'
import { currentDate } from '@/lib/dates'
import Sidebar from '@/components/layout/Sidebar'
import TopBar from '@/components/layout/TopBar'
import LoginPage from '@/pages/LoginPage'
import DashboardPage from '@/pages/DashboardPage'
import CompetitionsPage from '@/pages/CompetitionsPage'
import ParticipantsPage from '@/pages/ParticipantsPage'
import PoolsPage from '@/pages/PoolsPage'
import PlanningPage from '@/pages/PlanningPage'
import MatchesPage from '@/pages/MatchesPage'
import ReportsPage from '@/pages/ReportsPage'
import PresentationPage from '@/pages/PresentationPage'
import ConfirmHost, { askConfirm, askText } from '@/components/common/ConfirmHost'
import { setPassword } from '@/lib/auth'
import TimerSounds, { StopSoundButton } from '@/components/matches/TimerSounds'
import { Card, CardBody } from '@heroui/react'

export default function App() {
  // La 2ᵉ fenêtre (présentation) charge la même appli avec #/present
  if (location.hash.startsWith('#/present')) return <PresentationPage />

  const store = competitionStore.use()
  const db = useDbStatus()
  const activeCompetitionData = store.competitions[store.currentCompetitionId]
  const [isLoggedIn, setIsLoggedIn] = useState(getAuth())
  const [activeTab, setActiveTab] = useState('Accueil')
  const [isSidebarMini, setIsSidebarMini] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  if (!isLoggedIn) return <LoginPage onOk={() => { setAuth(true); setIsLoggedIn(true) }} />

  if (db.error) return (
    <div className="p-10">
      <Card><CardBody className="gap-2 p-6">
        <h2 className="text-xl font-semibold">Base de données inaccessible</h2>
        <p className="text-sm text-danger">{db.error}</p>
        <p className="text-sm">Fermez puis relancez l'application.</p>
      </CardBody></Card>
    </div>
  )
  if (!db.ready) return <div className="p-10 text-slate-500">Chargement des données…</div>

  const pendingMatchesCount = activeCompetitionData
    ? activeCompetitionData.matches.filter((m) => !m.isDone && m.scheduledDay && m.scheduledDay <= currentDate()).length
    : 0

  const noCompetitionCard = (
    <Card><CardBody className="p-6"><h2 className="text-xl font-semibold">Aucune compétition</h2><p>Créez-en une dans l'onglet Compétitions.</p></CardBody></Card>
  )

  const renderPage = () => {
    if (activeTab === 'Accueil') return <DashboardPage onGo={setActiveTab} />
    if (activeTab === 'Compétitions') return <CompetitionsPage activeData={activeCompetitionData} />
    if (!activeCompetitionData) return noCompetitionCard
    if (activeTab === 'Participants') return <ParticipantsPage competitionData={activeCompetitionData} query={searchQuery} />
    if (activeTab === 'Pools') return <PoolsPage competitionData={activeCompetitionData} />
    if (activeTab === 'Planning') return <PlanningPage competitionData={activeCompetitionData} query={searchQuery} />
    if (activeTab === 'Rapports') return <ReportsPage competitionData={activeCompetitionData} query={searchQuery} />
    return <MatchesPage competitionData={activeCompetitionData} onGo={setActiveTab} />
  }

  return (
    <div className="flex min-h-screen">
      <ConfirmHost />
      <TimerSounds windowKind="main" />
      <StopSoundButton />
      <Sidebar
        tab={activeTab} onTab={setActiveTab} mini={isSidebarMini} onToggle={() => setIsSidebarMini(!isSidebarMini)} todo={pendingMatchesCount}
        onPassword={async () => {
          if (!(await askConfirm({ title: 'Changer le mot de passe', message: 'Saisissez le mot de passe actuel.', password: true }))) return
          const newPassword = await askText({ title: 'Nouveau mot de passe', label: 'Nouveau mot de passe', type: 'password' })
          if (newPassword) setPassword(newPassword)
        }}
        onLogout={() => { setAuth(false); setIsLoggedIn(false); sessionStorage.a = '' }}
      />
      <div className="min-w-0 flex-1 print:bg-white">
        <TopBar competitionName={activeCompetitionData?.competition.name} query={searchQuery} onQuery={(q) => { setSearchQuery(q); if (q && !['Participants', 'Planning', 'Rapports'].includes(activeTab)) setActiveTab('Participants') }} />
        <main className="mx-auto max-w-[1360px] px-10 pb-12 pt-8" key={store.currentCompetitionId + activeTab}>{renderPage()}</main>
      </div>
    </div>
  )
}
