import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import styles from './Map.module.css'

interface Props {
  text: string
  onSave: (text: string) => void
  onClose: () => void
}

export default function LabelWindow({ text: saved, onSave, onClose }: Props) {
  const [text, setText] = useState(saved)

  return (
    <Modal isOpen onClose={onClose} title={saved ? 'Editar texto' : 'Escrever no mapa'}>
      <form className={styles.form} onSubmit={event => { event.preventDefault(); onSave(text.trim()); onClose() }}>
        <label><span className="input-label">Texto</span><input className="input" autoFocus maxLength={60} value={text} onChange={event => setText(event.target.value)} /></label>
        <div className={styles.buttons}>
          {saved && <button type="button" className="btn btn-ghost" onClick={() => { onSave(''); onClose() }}>Apagar</button>}
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
