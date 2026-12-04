import { Button } from '@heroui/react'
import { askConfirm } from '@/components/common/ConfirmHost'
import { Play, Printer } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition } from '@/lib/store'
import { progressCompetition } from '@/lib/engine/advance'
import { findParticipantCategory, buildGroups } from '@/lib/engine/groups'
import { computePools, generatePools, poolsAreConsistent, singleMemberPools } from '@/lib/engine/pools'

export default function PoolActions({ competitionData }: { competitionData: CompetitionData }) {
  const isTournament = competitionData.competition.mode === 'tournoi'

  const startCompetition = async () => {
    if (buildGroups(competitionData).size === 0) return alert('Aucun groupe : ajoutez des participants admis et définissez les catégories.')
    const missingLabels = competitionData.participants.filter((p) => findParticipantCategory(competitionData, p) && !p.label).length
    if (missingLabels) return alert(`${missingLabels} participant(s) n’ont pas de label. Renseignez leur label dans l’onglet Participants.`)

    // Tournoi : pools à jour ? aucun pool à 1 seul membre ?
    let pools = competitionData.pools
    if (isTournament) {
      if (!poolsAreConsistent(competitionData)) pools = computePools(competitionData) // participants ajoutés / retirés depuis la génération
      const single = singleMemberPools(competitionData, pools)
      if (single.length) {
        return alert(`Impossible de lancer : un pool ne contient qu'un seul membre.\n\n${single.join('\n')}\n\nDéplacez des participants (mode permissif), changez de label ou ajoutez des participants.`)
      }
    }
    if (competitionData.isStarted && !(await askConfirm({
      title: 'Relancer la compétition',
      message: 'Relancer remet TOUS les matchs à zéro (scores et résultats perdus).\n\nSaisissez le mot de passe du compte pour confirmer.',
      confirmLabel: 'Relancer', danger: true, password: true,
    }))) return
    updateActiveCompetition((data) => {
      data.matches = []; data.winners = {}; data.completedStages = {}
      if (isTournament) data.pools = pools
      data.isStarted = true
      progressCompetition(data)
    })
  }

  return (
    <div className="no-print mb-4 flex flex-wrap gap-2">
      {isTournament && <Button variant="bordered" isDisabled={competitionData.isStarted} onPress={() => updateActiveCompetition((x) => generatePools(x))}>Générer les pools</Button>}
      <Button color="primary" startContent={<Play size={16} />} onPress={startCompetition}>{competitionData.isStarted ? 'Relancer' : 'Lancer la compétition'}</Button>
      <Button variant="bordered" startContent={<Printer size={16} />} onPress={() => window.print()}>Imprimer / PDF</Button>
    </div>
  )
}
