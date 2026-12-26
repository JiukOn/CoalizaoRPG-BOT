import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getCurrentHp, getMaxHp } from '../../../rules/attributes.ts'
import type { TableBeing } from '../table/being.ts'
import styles from './Map.module.css'

interface Props {
  being: TableBeing
  onSave: (hp: number) => void
  onClose: () => void
}

export default function LifeWindow({ being, onSave, onClose }: Props) {
  const current = getCurrentHp(being)
  const highest = getMaxHp(being)
  const [amount, setAmount] = useState('')
  const value = Math.max(0, Math.round(Number(amount)) || 0)

  const set = (hp: number) => {
    onSave(Math.max(0, highest ? Math.min(highest, hp) : hp))
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title={`Vida de ${getEntityName(being.name)}`}>
      <div className={styles.form}>
        <p>Está com <strong>{current}</strong>{highest ? ` de ${highest}` : ''}.</p>
        <label><span className="input-label">Valor</span><input className="input" autoFocus type="number" min={0} value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <div className={styles.buttons}>
          <button type="button" className="btn btn-secondary" disabled={amount === ''} onClick={() => set(value)}>Definir</button>
          <button type="button" className="btn btn-secondary" disabled={!value} onClick={() => set(current + value)}>Curar</button>
          <button type="button" className="btn btn-primary" disabled={!value} onClick={() => set(current - value)}>Dar dano</button>
        </div>
      </div>
    </Modal>
  )
}
