import { useCallback, useEffect, useState } from 'react'
import { Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react'
import { Copy, RefreshCw } from 'lucide-react'
import { remoteInfo, remoteRegenerateToken, remoteSetEnabled, remoteSetPublicUrl, type RemoteInfo } from '@/lib/remote'
import { askConfirm } from '@/components/common/ConfirmHost'

/** Fenêtre « Saisie mobile » : active le serveur, affiche le lien et le QR code à scanner avec le téléphone. */
export default function RemoteAccessModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<RemoteInfo | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(0)
  const [publicUrl, setPublicUrl] = useState('')
  const [copied, setCopied] = useState(false)

  const run = useCallback(async (action: () => Promise<RemoteInfo>) => {
    try { const result = await action(); setInfo(result); setError('') } catch (e) { setError(String(e)) }
  }, [])

  // Chargement à l'ouverture, puis rafraîchissement (nombre de téléphones connectés)
  useEffect(() => {
    if (!isOpen) return
    void run(async () => { const result = await remoteInfo(); setPublicUrl(result.publicUrl); return result })
    const timer = setInterval(() => { void remoteInfo().then(setInfo).catch(() => {}) }, 3000)
    return () => clearInterval(timer)
  }, [isOpen, run])

  const link = info?.links[Math.min(selected, (info?.links.length || 1) - 1)]

  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link.url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* presse-papiers indisponible */ }
  }

  const regenerate = async () => {
    const ok = await askConfirm({
      title: 'Nouveau code d\'accès',
      message: 'Les anciens liens et QR codes cesseront de fonctionner et les téléphones connectés seront déconnectés.',
      confirmLabel: 'Générer un nouveau code', danger: true,
    })
    if (ok) await run(remoteRegenerateToken)
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()} size="2xl" scrollBehavior="inside">
      <ModalContent>
        {() => (
          <>
            <ModalHeader>Saisie mobile des scores</ModalHeader>
            <ModalBody className="gap-4">
              <div className="flex items-center justify-between rounded-lg bg-default-100 p-3">
                <div>
                  <div className="font-medium">Activer le lien permanent de saisie mobile</div>
                  <small className="text-default-500">Le lien peut être enregistré dans les favoris du téléphone. Désactiver cette option révoque immédiatement les anciens liens et déconnecte les appareils.</small>
                </div>
                <Switch isSelected={!!info?.enabled} onValueChange={(v) => run(() => remoteSetEnabled(v))} aria-label="Activer le lien permanent de saisie mobile" />
              </div>

              {error && <p className="text-sm text-danger">{error}</p>}
              {info?.error && <p className="text-sm text-danger">{info.error}</p>}

              {info?.running && link && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip size="sm" color={info.clients > 0 ? 'success' : 'default'} variant="flat">{info.clients} appareil(s) connecté(s)</Chip>
                    {info.links.length > 1 && info.links.map((l, i) => (
                      <Button key={l.url} size="sm" variant={i === selected ? 'solid' : 'bordered'} color={i === selected ? 'primary' : 'default'} onPress={() => setSelected(i)}>{l.label}</Button>
                    ))}
                  </div>
                  <div className="grid items-center gap-4 sm:grid-cols-[220px_1fr]">
                    {/* QR généré par Rust (SVG) */}
                    <div className="h-[220px] w-[220px] overflow-hidden rounded-lg border border-default-200 bg-white" dangerouslySetInnerHTML={{ __html: link.qr }} />
                    <div className="grid gap-2">
                      <p className="text-sm">Scannez le QR code avec l'appareil photo du téléphone, ou ouvrez ce lien :</p>
                      <code className="break-all rounded-lg bg-default-100 p-2 text-xs">{link.url}</code>
                      <div><Button size="sm" startContent={<Copy size={14} />} onPress={copy}>{copied ? 'Copié' : 'Copier le lien'}</Button></div>
                      {link.kind === 'local' && <small className="text-default-500">Le téléphone doit être sur le même réseau Wi-Fi. Pour conserver le favori, l’adresse IP de cet ordinateur doit rester stable.</small>}
                    </div>
                  </div>
                </>
              )}
              {info?.enabled && !info.running && !info.error && <p className="text-sm text-default-500">Démarrage du serveur…</p>}

              <div className="grid gap-2 rounded-lg border border-default-200 p-3">
                <div className="font-medium">Accès hors du réseau local (optionnel)</div>
                <small className="text-default-500">
                  Renseignez l'adresse publique qui mène à cet ordinateur (redirection de port du routeur, Tailscale, tunnel Cloudflare…), par exemple <code>https://scores.mon-domaine.org</code>. Un second lien et QR code apparaîtront.
                </small>
                <div className="flex gap-2">
                  <Input size="sm" variant="bordered" aria-label="Adresse publique" placeholder="https://…" value={publicUrl} onValueChange={setPublicUrl} />
                  <Button size="sm" onPress={() => run(() => remoteSetPublicUrl(publicUrl))}>Enregistrer</Button>
                </div>
              </div>
            </ModalBody>
            <ModalFooter className="justify-between">
              <Button variant="light" color="danger" startContent={<RefreshCw size={14} />} onPress={regenerate}>Nouveau code d'accès</Button>
              <Button color="primary" onPress={onClose}>Fermer</Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  )
}
