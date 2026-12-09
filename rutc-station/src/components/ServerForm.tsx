import { useEffect, useState } from 'react'
import { Button, Card, CardBody, Input } from '@heroui/react'
import { Save } from 'lucide-react'
import { getConfig, setServer } from '../api'

/** Onglet « Serveur » : adresse de l'ordinateur central (celui qui fait tourner RUTC Manager). */
export default function ServerForm({ onSaved }: { onSaved: () => void }) {
  const [ip, setIp] = useState('')
  const [port, setPort] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { void getConfig().then((c) => { setIp(c.ip || ''); setPort(c.ip ? String(c.port) : '') }) }, [])

  const save = async () => {
    setSaving(true); setError('')
    try { await setServer(ip, port.trim() ? Number(port) : null); onSaved() }
    catch (e) { setError(String(e)) }
    finally { setSaving(false) }
  }

  return (
    <Card className="max-w-xl">
      <CardBody className="gap-4 p-6">
        <p className="text-sm text-default-600">Saisissez l’adresse IP de l’ordinateur qui fait tourner RUTC Manager.</p>
        <Input label="Adresse IP" placeholder="192.168.1.10" variant="bordered" value={ip} onValueChange={setIp} autoComplete="off" />
        <Input label="Port" placeholder="8787" type="number" variant="bordered" value={port} onValueChange={setPort} />
        {error && <p className="text-sm text-danger">{error}</p>}
        <div><Button color="primary" isLoading={saving} startContent={!saving && <Save size={16} />} onPress={save}>Enregistrer</Button></div>
      </CardBody>
    </Card>
  )
}
