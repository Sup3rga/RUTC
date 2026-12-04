import { Button } from '@heroui/react'
import { Trash2 } from 'lucide-react'
import { competitionStore } from '@/lib/store'
import { askConfirm } from '@/components/common/ConfirmHost'
import SimpleSelect from '@/components/common/SimpleSelect'

export default function CompetitionPicker() {
  const store = competitionStore.use()
  const list = Object.values(store.competitions)
  if (!list.length) return null

  const remove = async () => {
    const current = competitionStore.get().competitions[competitionStore.get().currentCompetitionId]
    if (!current) return
    const ok = await askConfirm({
      title: 'Supprimer la compétition',
      message: `« ${current.competition.name} » sera supprimée définitivement avec ses ${current.participants.length} participant(s) et ses ${current.matches.length} match(s).\n\nSaisissez le mot de passe du compte pour confirmer.`,
      confirmLabel: 'Supprimer', danger: true, password: true,
    })
    if (!ok) return
    await competitionStore.remove(current.competition.id)
  }

  return (
    <div className="mb-6 flex items-end gap-3">
      <SimpleSelect
        className="max-w-xs" label="Compétition active" value={store.currentCompetitionId}
        options={list.map((data) => ({ value: data.competition.id, label: data.competition.name }))}
        onChange={(v) => competitionStore.set?.(async (state) => { state.currentCompetitionId = v })}
      />
      <Button color="danger" variant="flat" startContent={<Trash2 size={16} />} onPress={remove}>Supprimer</Button>
    </div>
  )
}
