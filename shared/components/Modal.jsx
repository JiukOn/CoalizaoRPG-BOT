/* Modal.jsx — Reusable modal dialog with backdrop */
import { X } from '@shared/icons/index.jsx'
import DialogLayer from '@shared/components/DialogLayer.jsx'

export default function Modal({ isOpen, onClose, title, children }) {
  if (!isOpen) return null

  return (
    <DialogLayer label={typeof title === 'string' ? title : undefined} onClose={onClose} closeOnBackdrop>
      <div className="modal">
        <div className="card-header">
          <h3 className="card-title">{title}</h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </DialogLayer>
  )
}
