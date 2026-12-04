import { GitFork, Swords, Trophy, Users } from 'lucide-react'
import { Card, CardBody } from '@heroui/react'
import { competitionStore, liveMatchStore } from '@/lib/store'
import { buildGroups } from '@/lib/engine/groups'
import PageTitle from '@/components/common/PageTitle'
import StatCard from '@/components/dashboard/StatCard'
import Donut from '@/components/dashboard/Donut'
import LineChart from '@/components/dashboard/LineChart'
import RecentMatches from '@/components/dashboard/RecentMatches'
import CompetitionsTable from '@/components/dashboard/CompetitionsTable'

export default function DashboardPage({ onGo }: { onGo: (tab: string) => void }) {
  const store = competitionStore.use()
  const live = liveMatchStore.use().matchTimers
  const all = Object.values(store.competitions)
  const activeCompetitionData = store.competitions[store.currentCompetitionId]

  const rows = all.flatMap((data) => data.matches.map((m) => ({ competitionData: data, match: m })))
  const done = rows.filter((r) => r.match.isDone).length
  const onScreen = rows.filter((r) => !r.match.isDone && live[r.match.id]).length
  const waiting = rows.length - done - onScreen
  const pools = all.reduce((a, x) => a + Object.values(x.pools).reduce((b, p) => b + p.length, 0), 0)

  const perDay: Record<string, number> = {}
  rows.forEach((r) => r.match.validatedAt && (perDay[r.match.validatedAt] = (perDay[r.match.validatedAt] || 0) + 1))
  const points = Object.keys(perDay).sort().map((k) => [k, perDay[k]] as [string, number])

  const segments = [
    { name: 'Terminés', value: done, color: '#141c3a' },
    { name: 'À l’écran', value: onScreen, color: '#c8981a' },
    { name: 'À jouer', value: waiting, color: '#c9cfe0' },
  ]

  return (
    <>
      <PageTitle>Tableau de bord</PageTitle>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Compétitions" value={all.length} hint={activeCompetitionData ? `Active : ${activeCompetitionData.competition.name}` : 'Aucune active'} icon={Trophy} color="#5b5fc7" />
        <StatCard label="Participants" value={all.reduce((a, x) => a + x.participants.length, 0)} hint={activeCompetitionData ? `${activeCompetitionData.participants.length} dans la compétition active` : '—'} icon={Users} color="#3fa7a0" />
        <StatCard label="Matchs" value={rows.length} hint={`${done} terminés · ${waiting + onScreen} à jouer`} icon={Swords} color="#7a5cc7" />
        <StatCard label="Pools" value={pools} hint={activeCompetitionData ? `${buildGroups(activeCompetitionData).size} groupes actifs` : '—'} icon={GitFork} color="#4f86d9" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.5fr]">
        <Card shadow="sm"><CardBody className="p-5">
          <h3 className="mb-4 font-medium text-default-600">Avancement des matchs</h3>
          <div className="flex items-center gap-6">
            <Donut segments={segments} total={rows.length} />
            <ul className="grid gap-4">
              {segments.map((s) => (
                <li key={s.name} className="grid grid-cols-[12px_auto] items-center gap-x-2">
                  <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                  <small className="text-default-500">{s.name}</small>
                  <b className="col-start-2 text-2xl font-semibold">{s.value}</b>
                </li>
              ))}
            </ul>
          </div>
        </CardBody></Card>

        <Card shadow="sm"><CardBody className="p-5">
          <h3 className="mb-4 font-medium text-default-600">Matchs terminés par jour</h3>
          {points.length ? <LineChart points={points} /> : <p className="py-6 text-default-500">Les résultats apparaîtront ici dès le premier match validé.</p>}
        </CardBody></Card>
      </div>

      <RecentMatches rows={rows.slice(-6).reverse()} live={live} onSeeAll={() => onGo('Matchs')} />

      <h3 className="mb-3 mt-8 text-lg font-semibold">Compétitions</h3>
      <CompetitionsTable state={store} />
    </>
  )
}
