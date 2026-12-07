import type { CompetitionData } from '@/types'
import { sortedGroups } from '@/lib/engine/groups'
import PrintHeader from '@/components/common/PrintHeader'
import PoolActions from '@/components/pools/PoolActions'
import MovePlayers from '@/components/pools/MovePlayers'
import SwapPlayers from '@/components/pools/SwapPlayers'
import GroupCard from '@/components/pools/GroupCard'
import FinalsSummary from '@/components/pools/FinalsSummary'

/**
 * Onglet « Organisation » : l'ordre d'affichage est section par section ; dans une section,
 * catégorie par catégorie ; dans une catégorie, tous les labels avant de passer à la suivante.
 */
export default function PoolsOrganization({ competitionData }: { competitionData: CompetitionData }) {
  const groups = sortedGroups(competitionData)
  const isTournament = competitionData.competition.mode === 'tournoi'
  const { sections, categories } = competitionData.competition
  const pages = [...new Set(groups.map((g) => `${g.sectionId}|${g.categoryId}`))].map((key) => {
    const inPage = groups.filter((g) => `${g.sectionId}|${g.categoryId}` === key)
    const labels = [...new Set(inPage.map((g) => g.label))].map((label) => ({ label, groups: inPage.filter((g) => g.label === label) }))
    const sectionName = sections.find((s) => s.id === inPage[0].sectionId)?.name || ''
    const categoryName = categories.find((c) => c.id === inPage[0].categoryId)?.name || ''
    return { key, labels, title: sections.length > 1 ? `${categoryName} · ${sectionName}` : categoryName }
  })
  const sectionIds = [...new Set(groups.map((g) => g.sectionId))]

  return (
    <>
      <PoolActions competitionData={competitionData} />
      {isTournament && !competitionData.isStarted && Object.keys(competitionData.pools).length > 0 && (
        <>
          <SwapPlayers competitionData={competitionData} />
          {competitionData.competition.poolMode === 'permissive' && <MovePlayers competitionData={competitionData} />}
        </>
      )}
      {groups.length === 0 && <p className="text-default-500">Aucun groupe : ajoutez des participants admis, définissez les catégories et renseignez le label de chaque participant.</p>}
      {/* Impression : une page par catégorie (et par section), les labels côte à côte dans l'ordre (A à gauche, B à droite) */}
      <div className="hidden print:block">
        <style>{'@media print { @page { margin: 0.4in } }'}</style>
        {pages.map((page, i) => (
          <section key={page.key} className={i < pages.length - 1 ? 'break-after-page' : ''}>
            <PrintHeader />
            <div className="mb-4 grid items-center border-b-2 border-gold pb-2 text-xl font-bold" style={{ gridTemplateColumns: `repeat(${page.labels.length === 2 ? 3 : 1}, 1fr)` }}>
              {page.labels.length === 2
                ? (<><span className="text-left">{page.labels[0].label}</span><span className="text-center">{page.title}</span><span className="text-right">{page.labels[1].label}</span></>)
                : (<span className="text-center">{page.title}</span>)}
            </div>
            {/* Une ligne = un groupe de chaque label côte à côte ; une ligne n'est jamais coupée entre deux pages */}
            {Array.from({ length: Math.max(...page.labels.map((l) => l.groups.length)) }, (_, row) => (
              <div key={row} className="mb-3 grid items-start gap-4 break-inside-avoid" style={{ gridTemplateColumns: `repeat(${page.labels.length}, minmax(0, 1fr))` }}>
                {page.labels.map(({ label, groups: list }) => (
                  <div key={label} className="min-w-0">
                    {list[row] && <GroupCard competitionData={competitionData} groupKey={list[row].key} members={list[row].members} />}
                  </div>
                ))}
              </div>
            ))}
          </section>
        ))}
      </div>
      <div className="print:hidden">
      {sectionIds.map((sectionId) => {
        const inSection = groups.filter((g) => g.sectionId === sectionId)
        const categoryIds = [...new Set(inSection.map((g) => g.categoryId))]
        return (
          <div key={sectionId} className="mb-6">
            <h2 className="mb-3 mt-4 border-b-2 border-gold pb-1 text-2xl font-bold">{sections.find((s) => s.id === sectionId)?.name || sectionId}</h2>
            {categoryIds.map((categoryId) => (
              <div key={categoryId} className="mb-4">
                <h3 className="mb-2 text-lg font-semibold text-default-600">{categories.find((c) => c.id === categoryId)?.name || categoryId}</h3>
                {inSection.filter((g) => g.categoryId === categoryId).map((g) => (
                  <GroupCard key={g.key} competitionData={competitionData} groupKey={g.key} members={g.members} />
                ))}
              </div>
            ))}
          </div>
        )
      })}
      </div>
      <div className="print:hidden"><FinalsSummary competitionData={competitionData} /></div>
    </>
  )
}
