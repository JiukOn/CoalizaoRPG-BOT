import { useState, type FormEvent } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { playSound } from '../../sound.ts'
import styles from './Combat.module.css'

interface Props {
  isOnline: boolean
  onAward: (amount: number, reason: string) => void
  onClose: () => void
}

export default function RewardWindow({ isOnline, onAward, onClose }: Props) {
  const [amount, setAmount] = useState('10')
  const [reason, setReason] = useState('Vitória em combate')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    playSound('turn_alert')
    onAward(Number(amount), reason.trim())
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Dar XP">
      <form className={styles.window} onSubmit={submit}>
        <p className="text-muted">Cada jogador que está na mesa recebe este valor.</p>
        <label><span className="input-label">XP para cada jogador</span><input className="input" type="number" min={1} step={1} required value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label><span className="input-label">Motivo</span><input className="input" value={reason} onChange={event => setReason(event.target.value)} /></label>
        {!isOnline && <p role="alert">O servidor está desligado, então ninguém receberia o XP. Conecte primeiro.</p>}
        <button type="submit" className="btn btn-primary" disabled={!isOnline || !(Number(amount) > 0)}>Distribuir XP</button>
      </form>
    </Modal>
  )
}
