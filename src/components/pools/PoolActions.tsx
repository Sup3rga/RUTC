import { Button } from '@heroui/react'
import { askConfirm } from '@/components/common/ConfirmHost'
import { Ban, Play, Printer, Undo2 } from 'lucide-react'
import type { CompetitionData } from '@/types'
import { updateActiveCompetition, cancelCompetitionLaunch } from '@/lib/store'
import { resetCompetition } from '@/lib/factory'
import { progressCompetition } from '@/lib/engine/advance'
import { findParticipantCategory, buildGroups } from '@/lib/engine/groups'
import { formatDate } from '@/lib/dates'
import { getPerDay } from '@/lib/planner'
import { simulateCompetition } from '@/lib/engine/simulate'
import { canonicalPoolCountIssues, computePools, generatePools, poolsAreConsistent, singleMemberPools } from '@/lib/engine/pools'

export default function PoolActions({ competitionData }: { competitionData: CompetitionData }) {
  const isTournament = competitionData.competition.mode === 'tournoi'

  const startCompetition = async () => {
    if (buildGroups(competitionData).size === 0) return alert('Aucun groupe : ajoutez des participants admis et définissez les catégories.')
    const missingLabels = competitionData.participants.filter((p) => findParticipantCategory(competitionData, p) && !p.label).length
    if (missingLabels) return alert(`${missingLabels} participant(s) n’ont pas de label. Renseignez leur label dans l’onglet Participants.`)

    if (isTournament && competitionData.competition.canonicalPoolCount) {
      const issues = canonicalPoolCountIssues(competitionData)
      if (issues.length) return alert(`Impossible de lancer : le nombre de participants ne respecte pas la contrainte canonique (q × 2ⁿ, n ≥ 1).\n\n${issues.join('\n')}`)
    }

    // Tournoi : pools à jour ? aucun pool à 1 seul membre ?
    let pools = competitionData.pools
    if (isTournament) {
      if (!poolsAreConsistent(competitionData)) pools = computePools(competitionData) // participants ajoutés / retirés depuis la génération
      const single = singleMemberPools(competitionData, pools)
      if (single.length) {
        return alert(`Impossible de lancer : un pool ne contient qu'un seul membre.\n\n${single.join('\n')}\n\nDéplacez des participants (mode permissif), changez de label ou ajoutez des participants.`)
      }
    }
    // Simulation : combien de matchs au maximum, et sur combien de jours ?
    const perDay = getPerDay(competitionData.competition.id)
    const sim = simulateCompetition(competitionData, isTournament ? pools : {}, perDay)
    const lines = [
      `Simulation : au maximum ${sim.totalMatches} match(s) seront joués.`,
      sim.noDays
        ? 'Aucun jour disponible (dates manquantes, déjà passées ou entièrement en période d’inactivité).'
        : sim.fits
          ? `Avec ${perDay} match(s) par jour, ils tiennent sur ${sim.daysUsed} jour(s) de jeu, du ${formatDate(sim.firstDay)} au ${formatDate(sim.lastDay)}.`
          : sim.requiredPerDay
            ? `Avec ${perDay} match(s) par jour, les ${sim.availableDays} jour(s) disponibles ne suffisent pas. Il faudrait ${sim.requiredPerDay} match(s) par jour (${sim.daysUsed} jour(s) de jeu, du ${formatDate(sim.firstDay)} au ${formatDate(sim.lastDay)}) : la planification le fera automatiquement.`
            : `Même en augmentant le nombre de matchs par jour, la période (${sim.availableDays} jour(s) disponible(s)) est trop courte, avec ${competitionData.competition.minRestDays || 0} jour(s) de repos minimum. Allongez la période ou réduisez les jours de repos.`,
    ]
    const relaunch = competitionData.isStarted
    const ok = await askConfirm({
      title: relaunch ? 'Relancer la compétition' : 'Lancer la compétition',
      message: lines.join('\n\n') + (relaunch ? '\n\nRelancer remet TOUS les matchs à zéro (scores et résultats perdus). Saisissez le mot de passe du compte pour confirmer.' : ''),
      confirmLabel: relaunch ? 'Relancer' : 'Lancer', danger: relaunch, password: relaunch, strict: true,
    })
    if (!ok) return
    updateActiveCompetition((data) => {
      data.matches = []; data.winners = {}; data.completedStages = {}
      if (isTournament) data.pools = pools
      data.isStarted = true
      progressCompetition(data)
    })
  }

  const undoLaunch = async () => {
    const ok = await askConfirm({
      title: 'Annuler le lancement',
      message: 'Aucun match ne doit avoir été joué. Les matchs et pools générés seront supprimés, mais la compétition et ses participants seront conservés. Continuer ?',
      confirmLabel: 'Annuler le lancement',
      danger: true,
    })
    if (!ok) return
    if (!cancelCompetitionLaunch(competitionData.competition.id)) {
      alert('Impossible : au moins un match a déjà été joué, ou la compétition n’est pas lancée.')
    }
  }

  // Cas extrême : annule la compétition même si des matchs sont joués (mot de passe obligatoire)
  const cancelCompetition = async () => {
    const ok = await askConfirm({
      title: 'Annuler la compétition',
      message: 'CAS EXTRÊME. Tous les pools, matchs, scores et résultats seront supprimés, même si des matchs ont été joués. Les participants et les réglages sont conservés ; la compétition redevient « non lancée ». Cette action est irréversible. Saisissez le mot de passe du compte pour confirmer.',
      confirmLabel: 'Annuler la compétition', danger: true, password: true, strict: true,
    })
    if (ok) updateActiveCompetition((data) => resetCompetition(data))
  }

  return (
    <div className="no-print mb-4 flex flex-wrap gap-2">
      {isTournament && <Button variant="bordered" isDisabled={competitionData.isStarted} onPress={() => updateActiveCompetition((x) => generatePools(x))}>Générer les pools</Button>}
      {competitionData.isStarted && !competitionData.matches.some((m) => m.isDone || m.scoresPart1A.some((v) => v !== null) || m.scoresPart1B.some((v) => v !== null) || m.scorePart2A !== null || m.scorePart2B !== null) && (
        <Button color="warning" variant="flat" startContent={<Undo2 size={16} />} onPress={undoLaunch}>
          Annuler le lancement
        </Button>
      )}
      <Button color="primary" startContent={<Play size={16} />} onPress={startCompetition}>{competitionData.isStarted ? 'Relancer' : 'Lancer la compétition'}</Button>
      {competitionData.isStarted && <Button color="danger" variant="flat" startContent={<Ban size={16} />} onPress={cancelCompetition}>Annuler la compétition</Button>}
      <Button variant="bordered" startContent={<Printer size={16} />} onPress={() => window.print()}>Imprimer / PDF</Button>
    </div>
  )
}
