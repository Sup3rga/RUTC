import { Button, Switch } from '@heroui/react'
import { Play, Square } from 'lucide-react'
import Section from '@/components/common/Section'
import SimpleSelect from '@/components/common/SimpleSelect'
import { END_SECONDS, playEnd, playTick, soundConfigStore, stopAllSounds, type Preset, type SoundSlot } from '@/lib/sound'

const MAX_FILE_BYTES = 700 * 1024

interface SlotProps { title: string; help: string; slot: 'tick' | 'end'; presets: { value: Preset; label: string }[]; onTest: () => void }

function SlotEditor({ title, help, slot, presets, onTest }: SlotProps) {
  const cfg = soundConfigStore.use()
  const current: SoundSlot = cfg[slot]
  const edit = (fn: (s: SoundSlot) => void) => soundConfigStore.set((c) => fn(c[slot]))

  const pickFile = (file?: File) => {
    if (!file) return
    if (file.size > MAX_FILE_BYTES) return alert('Fichier trop lourd (700 Ko maximum). Choisissez un son plus court.')
    const reader = new FileReader()
    reader.onload = () => edit((s) => { s.preset = 'custom'; s.custom = String(reader.result); s.customName = file.name })
    reader.readAsDataURL(file)
  }

  return (
    <div className="grid gap-3 rounded-xl border border-divider p-4">
      <div>
        <b>{title}</b>
        <p className="text-sm text-default-500">{help}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <SimpleSelect className="w-60" label="Son" value={current.preset}
          options={[...presets, { value: 'custom', label: current.customName ? `Mon fichier : ${current.customName}` : 'Mon fichier…' }]}
          onChange={(v) => edit((s) => { s.preset = v as Preset })} />
        <Button variant="bordered" startContent={<Play size={16} />} onPress={onTest}>Tester</Button>
        {slot === 'end' && <Button variant="flat" color="danger" startContent={<Square size={14} />} onPress={stopAllSounds}>Arrêter</Button>}
      </div>
      <div>
        <input type="file" accept="audio/*" className="text-sm" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
        <p className="mt-1 text-xs text-default-500">Importer un son (mp3, wav, ogg… 700 Ko max). Il est utilisé dès qu'il est choisi.</p>
      </div>
    </div>
  )
}

/** Réglages des sons du minuteur. */
export default function SoundConfig() {
  const cfg = soundConfigStore.use()
  return (
    <Section title="Sons du minuteur">
      <Switch isSelected={cfg.enabled} onValueChange={(v) => soundConfigStore.set((c) => { c.enabled = v })}>Activer les sons pendant les matchs</Switch>
      <div className="flex flex-wrap items-end gap-6">
        <SimpleSelect className="w-72" label="Jouer les sons sur" value={cfg.playOn}
          options={[{ value: 'presentation', label: 'La fenêtre de présentation' }, { value: 'main', label: 'La fenêtre principale' }, { value: 'both', label: 'Les deux fenêtres' }]}
          onChange={(v) => soundConfigStore.set((c) => { c.playOn = v as typeof c.playOn })} />
        <label className="grid gap-1 text-sm">
          Volume : {Math.round(cfg.volume * 100)} %
          <input type="range" min={0} max={100} value={Math.round(cfg.volume * 100)} onChange={(e) => soundConfigStore.set((c) => { c.volume = Number(e.target.value) / 100 })} />
        </label>
      </div>
      <SlotEditor slot="tick" title="Compte à rebours" help="Joué à chaque seconde pendant les 10 dernières secondes."
        presets={[{ value: 'bip', label: 'Bip' }, { value: 'tic', label: 'Tic' }, { value: 'cloche', label: 'Cloche' }]} onTest={() => playTick(soundConfigStore.get())} />
      <SlotEditor slot="end" title="Temps écoulé" help={`Joué en boucle pendant ${END_SECONDS} secondes quand le temps est écoulé. Un bouton « Couper le son » apparaît pendant la sonnerie.`}
        presets={[{ value: 'buzzer', label: 'Buzzer' }, { value: 'sirene', label: 'Sirène' }, { value: 'cloche', label: 'Cloche' }]} onTest={() => playEnd(soundConfigStore.get())} />
    </Section>
  )
}
