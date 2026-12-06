import { useRef } from 'react'
import { Button } from '@heroui/react'
import { Download, Upload } from 'lucide-react'

interface Props {
  onImport: (file: File) => void | Promise<void>
  onExport: () => void | Promise<void>
  canExport: boolean
  isDisabled?: boolean
}

/** Boutons « Importer (Excel / CSV) » et « Exporter (Excel) ». */
export default function ImportExportButtons({ onImport, onExport, canExport, isDisabled }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="bordered" isDisabled={isDisabled} startContent={<Upload size={16} />} onPress={() => input.current?.click()}>Importer</Button>
      <Button variant="bordered" isDisabled={isDisabled || !canExport} startContent={<Download size={16} />} onPress={() => void onExport()}>Exporter</Button>
      <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden"
        onChange={async (e) => { const file = e.target.files?.[0]; if (file) await onImport(file); e.target.value = '' }} />
    </div>
  )
}
