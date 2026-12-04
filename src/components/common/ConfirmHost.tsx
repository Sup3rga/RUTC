import { useState, useSyncExternalStore } from 'react'
import { Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@heroui/react'
import { verifyPassword } from '@/lib/auth'

/*
 * Boîtes de confirmation de l'application.
 * Pourquoi pas window.confirm() ? Avec le plugin « dialog » de Tauri, confirm() devient asynchrone :
 * il renvoie une promesse (toujours « vraie ») et l'action s'exécutait avant même la réponse.
 * Ici, chaque fonction renvoie une vraie promesse qu'il faut attendre (`await`).
 */

interface Request {
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  danger: boolean
  needPassword: boolean
  input?: { label: string; type: 'text' | 'password' }
  dismissable: boolean
  resolve: (value: string | boolean | null) => void
}

let current: Request | null = null
const listeners = new Set<() => void>()
const setCurrent = (r: Request | null) => { current = r; listeners.forEach((f) => f()) }

interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** Exige le mot de passe du compte avant de confirmer (actions risquées). */
  password?: boolean
  /** Interdit de fermer par Échap / clic à côté (utile quand « Annuler » a un sens précis). */
  strict?: boolean
}

/** true = confirmé, false = annulé. */
export function askConfirm(o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => setCurrent({
    title: o.title || 'Confirmation', message: o.message,
    confirmLabel: o.confirmLabel || 'Confirmer', cancelLabel: o.cancelLabel || 'Annuler',
    danger: !!o.danger, needPassword: !!o.password, dismissable: !o.strict,
    resolve: (v) => resolve(v === true),
  }))
}

/** Demande une saisie (ex. nouveau mot de passe). null = annulé. */
export function askText(o: { title: string; label: string; type?: 'text' | 'password'; message?: string }): Promise<string | null> {
  return new Promise((resolve) => setCurrent({
    title: o.title, message: o.message || '', confirmLabel: 'Valider', cancelLabel: 'Annuler',
    danger: false, needPassword: false, dismissable: true,
    input: { label: o.label, type: o.type || 'text' },
    resolve: (v) => resolve(typeof v === 'string' ? v : null),
  }))
}

/** À monter une seule fois (dans App). */
export default function ConfirmHost() {
  const request = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => current)
  return request ? <Dialog key={request.title + request.message} request={request} /> : null
}

function Dialog({ request }: { request: Request }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  const close = (result: string | boolean | null) => { setCurrent(null); request.resolve(result) }
  const submit = () => {
    if (request.needPassword && !verifyPassword(value)) { setError('Mot de passe incorrect.'); return }
    if (request.input) { if (!value) { setError('Champ obligatoire.'); return } return close(value) }
    close(true)
  }
  const hasField = request.needPassword || !!request.input
  const label = request.input?.label || 'Mot de passe du compte'
  const type = request.input?.type || 'password'

  return (
    <Modal isOpen isDismissable={request.dismissable} hideCloseButton={!request.dismissable} onOpenChange={(open) => { if (!open) close(request.input ? null : false) }}>
      <ModalContent>
        <ModalHeader>{request.title}</ModalHeader>
        <ModalBody>
          {request.message && <p className="whitespace-pre-line text-sm">{request.message}</p>}
          {hasField && (
            <Input autoFocus label={label} type={type} variant="bordered" value={value} isInvalid={!!error} errorMessage={error}
              onValueChange={(v) => { setValue(v); setError('') }} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" onPress={() => close(request.input ? null : false)}>{request.cancelLabel}</Button>
          <Button color={request.danger ? 'danger' : 'primary'} onPress={submit}>{request.confirmLabel}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
