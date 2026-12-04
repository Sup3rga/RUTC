import { Modal, ModalContent, ModalHeader, ModalBody } from '@heroui/react'

/** Modal affiché lors d'opérations asynchrones (création, modification, etc.) */
export function LoadingModal({ isOpen, onClose, title = 'Opération en cours' }) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onClose} size="sm" scrollBehavior="outside">
      <ModalContent className="flex flex-col items-center justify-center p-8">
        <ModalHeader className="mb-4">{title}</ModalHeader>
        <div className="flex flex-col items-center gap-4">
          <div className="spinner spinner-sm" />
          <p className="text-default-600">Veuillez patienter...</p>
        </div>
      </ModalContent>
    </Modal>
  )
}