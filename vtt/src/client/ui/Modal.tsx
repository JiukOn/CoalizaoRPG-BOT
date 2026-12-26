import type { ReactNode } from 'react'
import DialogLayer from './DialogLayer.tsx'
import { Glyph } from './Glyph.tsx'

interface Props {
  isOpen: boolean
  title: string
  onClose: () => void
  children?: ReactNode
}

export default function Modal({ isOpen, onClose, title, children }: Props) {
  if (!isOpen) return null
  return (
    <DialogLayer label={title} onClose={onClose} closeOnBackdrop>
      <div className="modal">
        <div className="card-header">
          <h3 className="card-title">{title}</h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar"><Glyph name="fechar" size={18} /></button>
        </div>
        {children}
      </div>
    </DialogLayer>
  )
}
