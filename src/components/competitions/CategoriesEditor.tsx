import type { CompetitionData } from '@/types'
import Section from '@/components/common/Section'
import AddCategory from './AddCategory'
import CategoryCard from './CategoryCard'

export default function CategoriesEditor({ competitionData }: { competitionData: CompetitionData }) {
  return (
    <>
      <Section title="Catégories">
        <AddCategory competitionData={competitionData} />
        {competitionData.isStarted && <p className="text-sm text-warning-600">La compétition est lancée : les scores min/max ne sont plus modifiables.</p>}
      </Section>
      {competitionData.competition.categories.map((category) => <CategoryCard key={category.id} competitionData={competitionData} category={category} />)}
    </>
  )
}
