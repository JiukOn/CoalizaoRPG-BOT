import { useState } from 'react'
import Modal from '../../ui/Modal.tsx'
import { Glyph } from '../../ui/Glyph.tsx'
import { ambience, type Theme } from '../../sound/ambience.ts'
import styles from './Story.module.css'

interface Props {
  onChange: (theme: string, volume: number) => void
  onClose: () => void
}

const THEMES: { id: Theme, name: string, detail: string, icon: string }[] = [
  { id: 'none', name: 'Silêncio', detail: 'Nenhum som de fundo', icon: 'mudo' },
  { id: 'dungeon', name: 'Masmorra', detail: 'Ecos, goteiras e vento', icon: 'castelo' },
  { id: 'forest', name: 'Floresta', detail: 'Brisa e pássaros', icon: 'madeira' },
  { id: 'storm', name: 'Tempestade', detail: 'Chuva e trovões', icon: 'chuva' },
  { id: 'tavern', name: 'Taverna', detail: 'Conversas e lareira', icon: 'caneca' },
  { id: 'battle', name: 'Batalha', detail: 'Tambores e tensão', icon: 'corpo' },
]

export default function Ambience({ onChange, onClose }: Props) {
  const [theme, setTheme] = useState(ambience.current)
  const [volume, setVolume] = useState(ambience.volume)
  const [isMuted, setIsMuted] = useState(ambience.isMuted)

  const choose = (next: Theme) => {
    setTheme(next)
    ambience.play(next)
    onChange(next, volume)
  }

  const changeVolume = (next: number) => {
    setVolume(next)
    ambience.setVolume(next)
    onChange(theme, next)
  }

  const mute = () => {
    ambience.mute(!isMuted)
    setIsMuted(!isMuted)
  }

  return (
    <Modal isOpen onClose={onClose} title="Som ambiente">
      <div className={`${styles.form} ${styles.small}`}>
        <ul className={styles.themes}>
          {THEMES.map(({ id, name, detail, icon }) => (
            <li key={id}>
              <button type="button" aria-pressed={theme === id} onClick={() => choose(id)}>
                <Glyph name={icon} size={22} />
                <span><strong>{name}</strong><small>{detail}</small></span>
              </button>
            </li>
          ))}
        </ul>
        <label><span className="input-label">Volume na mesa: {Math.round(volume * 100)}%</span><input className={styles.volume} type="range" min={0} max={1} step={0.05} value={volume} onChange={event => changeVolume(Number(event.target.value))} /></label>
        <button type="button" className="btn btn-ghost" aria-pressed={isMuted} onClick={mute}><Glyph name={isMuted ? 'som' : 'mudo'} size={16} /> {isMuted ? 'Voltar a ouvir aqui' : 'Silenciar só para mim'}</button>
      </div>
    </Modal>
  )
}
