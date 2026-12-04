// Import de compétitions : remplacement ou copie avec de nouveaux identifiants.
import type { CompetitionData } from '@/types'
import { competitionStore } from '@/lib/store'
import { generateId } from '@/lib/factory'
import { askConfirm } from '@/components/common/ConfirmHost'

/** Copie indépendante : nouvel id de compétition, de participants et de matchs (références recalculées). */
export function cloneAsCopy(source: CompetitionData): CompetitionData {
  const copy: CompetitionData = JSON.parse(JSON.stringify(source))
  const ids = new Map<string, string>()
  copy.competition.id = generateId()
  copy.competition.name = `${copy.competition.name} (copie)`
  for (const p of copy.participants) { const id = generateId(); ids.set(p.id, id); p.id = id }
  const map = (id: string) => ids.get(id) ?? id
  for (const m of copy.matches) { m.id = generateId(); m.participantAId = map(m.participantAId); m.participantBId = map(m.participantBId) }
  for (const key of Object.keys(copy.pools)) copy.pools[key] = copy.pools[key].map((pool) => pool.map(map))
  for (const key of Object.keys(copy.winners)) copy.winners[key] = map(copy.winners[key])
  return copy
}

/** Ajoute les compétitions importées. Si l'id existe déjà : on demande « remplacer » ou « copie ». */
export async function importCompetitions(list: CompetitionData[]) {
  const result = { added: 0, replaced: 0, copied: 0 }
  const toStore: CompetitionData[] = []
  for (const data of list) {
    const exists = !!competitionStore.get().competitions[data.competition.id]
    if (!exists) { toStore.push(data); result.added++; continue }
    const replace = await askConfirm({
      title: 'Compétition déjà présente', message: `« ${data.competition.name} » existe déjà. Que faire ?`,
      confirmLabel: 'Remplacer', cancelLabel: 'Importer comme copie', danger: true, strict: true,
    })
    if (replace) { toStore.push(data); result.replaced++ } else { toStore.push(cloneAsCopy(data)); result.copied++ }
  }
  if (toStore.length) {
    await competitionStore.set((state) => {
      for (const data of toStore) state.competitions[data.competition.id] = data
      state.currentCompetitionId = toStore[toStore.length - 1].competition.id
    })
  }
  return result
}
