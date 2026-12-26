import { useEffect, useRef } from 'react'
import Portrait from '@shared/components/Portrait.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getReadingTime, type Dialogue } from './dialogue.ts'
import styles from './SpokenLine.module.css'

export default function SpokenLine({ dialogue, onClose }: { dialogue: Dialogue, onClose: () => void }) {
  const { speakerName, speakerAvatar, speakerRole, text, emotion = 'neutral' } = dialogue

  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    const timer = setTimeout(() => closeRef.current(), getReadingTime(dialogue.text))
    return () => clearTimeout(timer)
  }, [dialogue])

  return (
    <aside className={`plate ${styles.line}`} data-mood={emotion} role="status" aria-label={`Fala de ${speakerName}`}>
      <div className={styles.portrait}><Portrait src={speakerAvatar} name={speakerName} /></div>
      <div className={styles.words}>
        <p><strong>{speakerName}</strong> {speakerRole && <small>{speakerRole}</small>}</p>
        <blockquote>{text}</blockquote>
      </div>
      <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar fala"><Glyph name="fechar" size={18} /></button>
    </aside>
  )
}
