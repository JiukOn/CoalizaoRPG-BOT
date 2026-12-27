import { Glyph } from '../ui/Glyph.tsx'
import styles from './RewardNotice.module.css'

export default function RewardNotice({ text, onClose }: { text: string, onClose: () => void }) {
  return (
    <section className={`plate ${styles.reward}`} role="status" aria-label="Recompensa">
      <Glyph name="moedas" size={22} />
      <p>{text}</p>
      <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar recompensa"><Glyph name="fechar" size={16} /></button>
    </section>
  )
}
