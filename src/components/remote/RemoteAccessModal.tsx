import { useCallback, useEffect, useState } from 'react'
import { Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react'
import { Copy, RefreshCw } from 'lucide-react'
import { remoteInfo, remoteStart, remoteRegenerateToken, remoteSetEnabled, remoteSetPublicUrl, type RemoteInfo, type RemoteLink } from '@/lib/remote'
import { askConfirm } from '@/components/common/ConfirmHost'

/** Fenêtre « Saisie mobile » : présente séparément le lien permanent et le lien temporaire. */
export default function RemoteAccessModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<RemoteInfo | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(0)
  const [selectedPermanent, setSelectedPermanent] = useState(0)
  const [publicUrl, setPublicUrl] = useState('')
  const [copied, setCopied] = useState<'permanent' | 'temporary' | null>(null)

  const run = useCallback(async (action: () => Promise<RemoteInfo>) => {
    try {
      const result = await action()
      setInfo(result)
      setError('')
    } catch (e) { setError(String(e)) }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    void run(async () => {
      const result = await remoteStart()
      setPublicUrl(result.publicUrl)
      return result
    })
    const timer = setInterval(() => { void remoteInfo().then(setInfo).catch(() => {}) }, 3000)
    return () => clearInterval(timer)
  }, [isOpen, run])

  const link = info?.links[Math.min(selected, (info?.links.length || 1) - 1)]
  // La carte réseau choisie pour le favori est mémorisée (sinon la sélection revenait à la première à chaque ouverture).
  const savedLabel = (() => { try { return localStorage.getItem('rutc2.remotePermanentIface') || '' } catch { return '' } })()
  const savedIndex = info ? info.permanentLinks.findIndex((l) => l.label === savedLabel) : -1
  const permanentIndex = savedIndex >= 0 ? savedIndex : Math.min(selectedPermanent, (info?.permanentLinks.length || 1) - 1)
  const permanentLink = info?.permanentLinks[permanentIndex]
  const choosePermanent = (index: number) => {
    setSelectedPermanent(index)
    try { localStorage.setItem('rutc2.remotePermanentIface', info?.permanentLinks[index]?.label || '') } catch { /* stockage indisponible */ }
  }

  const copy = async (target: 'permanent' | 'temporary', item?: RemoteLink) => {
    if (!item) return
    try {
      await navigator.clipboard.writeText(item.url)
      setCopied(target)
      setTimeout(() => setCopied(null), 1500)
    } catch { /* presse-papiers indisponible */ }
  }

  const regenerate = async () => {
    const ok = await askConfirm({
      title: 'Nouveau lien temporaire',
      message: 'Les anciens liens temporaires et leurs QR codes cesseront de fonctionner. Le lien permanent restera strictement identique.',
      confirmLabel: 'Générer un nouveau lien', danger: true,
    })
    if (ok) await run(remoteRegenerateToken)
  }

  const linkSelector = (items: RemoteLink[], value: number, setValue: (n: number) => void) => items.length > 1 && (
    <div className="flex flex-wrap gap-2">
      {items.map((item, index) => <Button key={item.url} size="sm" variant={index === value ? 'solid' : 'bordered'} color={index === value ? 'primary' : 'default'} onPress={() => setValue(index)}>{item.label}</Button>)}
    </div>
  )

  const linkContent = (item: RemoteLink | undefined, type: 'permanent' | 'temporary') => item && (
    <div className="flex items-center gap-4 sm:grid-cols-[180px_1fr]">
      <div className="h-[230px] w-[230px] flex-4 overflow-hidden rounded-lg border border-default-200 bg-white" dangerouslySetInnerHTML={{ __html: item.qr }} />
      <div className="grid gap-2 flex-6">
        <p className="text-sm">Scannez le QR code ou ouvrez ce lien... :</p>
        <code className="break-all rounded-lg bg-default-100 p-2 text-xs">{item.url}</code>
        <div><Button size="sm" startContent={<Copy size={14} />} onPress={() => copy(type, item)}>{copied === type ? 'Copié' : `Copier le lien ${type === 'permanent' ? 'permanent' : 'temporaire'}`}</Button></div>
        {item.kind === 'local' && <small className="text-default-500">Le téléphone doit être sur le même réseau Wi-Fi. La stabilité du favori dépend de l’adresse IP de cet ordinateur.</small>}
      </div>
    </div>
  )

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()} size="2xl" scrollBehavior="inside">
      <ModalContent>
        {() => <>
          <ModalHeader>Saisie mobile des scores</ModalHeader>
          <ModalBody className="gap-4">
            <div className="flex items-center justify-between gap-3 rounded-lg bg-default-100 p-3">
              <div>
                <div className="font-medium">Autoriser le lien permanent</div>
                <small className="text-default-500">Son URL ne change jamais. La désactivation révoque immédiatement cet accès, sans modifier le lien ni les liens temporaires.</small>
              </div>
              <Switch isSelected={!!info?.permanentEnabled} onValueChange={(value) => run(() => remoteSetEnabled(value))} aria-label="Autoriser le lien permanent" />
            </div>

            {error && <p className="text-sm text-danger">{error}</p>}
            {info?.error && <p className="text-sm text-danger">{info.error}</p>}

            {info?.running ? <>
              <section className="grid gap-3 rounded-lg border border-default-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">Lien permanent</div>
                    <small className="text-default-500">À enregistrer dans les favoris. Le même lien redevient valide si tu réactives l’autorisation.</small>
                  </div>
                  <Chip size="sm" color={info.permanentEnabled ? 'success' : 'danger'} variant="flat">{info.permanentEnabled ? 'Autorisé' : 'Révoqué'}</Chip>
                </div>
                {linkSelector(info.permanentLinks, permanentIndex, choosePermanent)}
                {linkContent(permanentLink, 'permanent')}
              </section>

              <section className="grid gap-3 rounded-lg border border-default-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">Lien temporaire</div>
                    <small className="text-default-500">Lien à code aléatoire. Il peut être renouvelé sans affecter le lien permanent.</small>
                  </div>
                  <Chip size="sm" color={info.clients > 0 ? 'success' : 'default'} variant="flat">{info.clients} appareil(s) connecté(s)</Chip>
                </div>
                {linkSelector(info.links, selected, setSelected)}
                {linkContent(link, 'temporary')}
              </section>
            </> : <p className="text-sm text-default-500">Le serveur mobile démarre à l’ouverture de cette fenêtre. Le lien temporaire reste disponible même si le lien permanent est révoqué.</p>}

            <div className="grid gap-2 rounded-lg border border-default-200 p-3">
              <div className="font-medium">Accès hors du réseau local (optionnel)</div>
              <small className="text-default-500">Adresse publique menant à cet ordinateur (redirection de port, Tailscale, tunnel Cloudflare…), par exemple <code>https://scores.mon-domaine.org</code>.</small>
              <div className="flex gap-2">
                <Input size="sm" variant="bordered" aria-label="Adresse publique" placeholder="https://…" value={publicUrl} onValueChange={setPublicUrl} />
                <Button size="sm" onPress={() => run(() => remoteSetPublicUrl(publicUrl))}>Enregistrer</Button>
              </div>
            </div>
          </ModalBody>
          <ModalFooter className="justify-between">
            <Button variant="light" color="danger" startContent={<RefreshCw size={14} />} onPress={regenerate} isDisabled={!info?.running}>Nouveau lien temporaire</Button>
            <Button color="primary" onPress={onClose}>Fermer</Button>
          </ModalFooter>
        </>}
      </ModalContent>
    </Modal>
  )
}
