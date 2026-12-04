import { Button, Chip, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@heroui/react'
import { competitionStore } from '@/lib/store'
import { formatDate } from '@/lib/dates'
import { setParticipantForfeit, upcomingMatchesOf } from '@/lib/engine/forfeit'
import { participantFullName, stageDescription } from '@/lib/engine/labels'

interface Props { participantId: string | null; onClose: () => void }

/** Déclarer un participant forfait : pour un match précis ou pour tous les matchs à venir. */
export default function ForfeitModal({ participantId, onClose }: Props) {
  const store = competitionStore.use()
  const competitionData = store.competitions[store.currentCompetitionId]
  const participant = competitionData?.participants.find((x) => x.id === participantId)
  const matches = participant ? upcomingMatchesOf(competitionData, participant.id) : []

  return (
    <Modal isOpen={!!participant} onOpenChange={(o) => !o && onClose()} size="2xl" scrollBehavior="inside">
      <ModalContent>
        {(close) => (
          <>
            <ModalHeader>Forfait : {participant && `${participant.firstName} ${participant.lastName}`}</ModalHeader>
            <ModalBody>
              <div className="flex items-center justify-between rounded-lg bg-default-100 p-3">
                <span>Tous les matchs à venir {participant?.forfeit && <Chip size="sm" color="danger" variant="flat">forfait</Chip>}</span>
                <Button size="sm" color={participant?.forfeit ? 'default' : 'danger'} variant={participant?.forfeit ? 'bordered' : 'solid'}
                  onPress={() => competitionStore.set?.(async (data) => setParticipantForfeit(data.competitions[data.currentCompetitionId], participant!.id, 'all', !participant?.forfeit))}>
                  {participant?.forfeit ? 'Lever le forfait' : 'Déclarer forfait'}
                </Button>
              </div>
              <h4 className="mt-2 font-medium">Match par match</h4>
              {matches.length === 0 && <p className="text-default-500">Aucun match à venir pour ce participant.</p>}
              {matches.map((match) => {
                const on = match.participantAId === participant!.id ? match.forfeitA : match.forfeitB
                return (
                  <div key={match.id} className="flex items-center justify-between gap-3 border-b border-divider py-2">
                    <div>
                      <div>{participantFullName(competitionData, match.participantAId)} vs {participantFullName(competitionData, match.participantBId)}</div>
                      <small className="text-default-500">{stageDescription(competitionData, match.stage)} · {formatDate(match.scheduledDay)}</small>
                    </div>
                    <Button size="sm" color={on ? 'default' : 'danger'} variant={on ? 'bordered' : 'flat'}
                      onPress={() => competitionStore.set?.(async (data) => setParticipantForfeit(data.competitions[data.currentCompetitionId], participant!.id, match.id, !on))}>
                      {on ? 'Lever' : 'Forfait'}
                    </Button>
                  </div>
                )
              })}
            </ModalBody>
            <ModalFooter><Button color="primary" onPress={close}>Fermer</Button></ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  )
}
