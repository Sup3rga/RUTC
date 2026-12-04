import { useState } from 'react'
import { Button, Checkbox } from '@heroui/react'
import { Download, Upload } from 'lucide-react'
import { open, save } from '@tauri-apps/plugin-dialog'
import { competitionStore } from '@/lib/store'
import { dbExportCompetitions, dbReadCompetitionsFile } from '@/lib/database'
import { importCompetitions } from '@/lib/transfer'
import Section from '@/components/common/Section'

const FILTERS = [{ name: 'Base RUTC', extensions: ['sqlite', 'db'] }]
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'competition'

/** Export (sélection ou tout) et import de compétitions au format SQLite. */
export default function DatabaseTransfer() {
  const store = competitionStore.use()
  const list = Object.values(store.competitions)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (job: () => Promise<string>) => {
    setBusy(true); setMessage('')
    try { setMessage(await job()) } catch (e) { setMessage(`Erreur : ${e instanceof Error ? e.message : String(e)}`) } finally { setBusy(false) }
  }

  const exportIds = (ids: string[]) => run(async () => {
    if (!ids.length) return 'Aucune compétition à exporter.'
    const first = store.competitions[ids[0]]?.competition.name || 'competition'
    const path = await save({ defaultPath: ids.length === 1 ? `rutc-${slug(first)}.sqlite` : 'rutc-competitions.sqlite', filters: FILTERS })
    if (!path) return ''
    const n = await dbExportCompetitions(ids, path)
    return `${n} compétition(s) exportée(s) dans ${path}`
  })

  const importFile = () => run(async () => {
    const path = await open({ multiple: false, filters: FILTERS })
    if (!path || Array.isArray(path)) return ''
    const data = await dbReadCompetitionsFile(path)
    if (!data.length) return 'Ce fichier ne contient aucune compétition.'
    const r = await importCompetitions(data)
    return `Import terminé : ${r.added} ajoutée(s), ${r.replaced} remplacée(s), ${r.copied} copie(s).`
  })

  const toggle = (id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n })
  const chosen = [...selected].filter((id) => store.competitions[id])

  return (
    <Section title="Exporter / importer des compétitions">
      <p className="text-sm text-default-500">Les compétitions sont enregistrées dans un fichier SQLite que l'on peut sauvegarder, transférer ou réimporter.</p>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {list.map((d) => (
            <Checkbox key={d.competition.id} isSelected={selected.has(d.competition.id)} onValueChange={(on) => toggle(d.competition.id, on)}>{d.competition.name}</Checkbox>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="bordered" startContent={<Download size={16} />} isDisabled={busy || !chosen.length} onPress={() => exportIds(chosen)}>Exporter la sélection ({chosen.length})</Button>
        <Button variant="bordered" startContent={<Download size={16} />} isDisabled={busy || !list.length} onPress={() => exportIds(list.map((d) => d.competition.id))}>Tout exporter</Button>
        <Button color="primary" startContent={<Upload size={16} />} isDisabled={busy} onPress={importFile}>Importer un fichier…</Button>
      </div>
      {message && <p className="text-sm">{message}</p>}
    </Section>
  )
}
