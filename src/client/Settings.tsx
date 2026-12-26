import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { sfx } from '@shared/utils/sfxPlayer.js'
import { ACCENTS, readAppearance, saveAppearance, type Appearance, type Theme } from './appearance.ts'
import { playSound } from './sound.ts'
import styles from './Settings.module.css'

const THEMES: [Theme, string][] = [['dark', 'Escuro'], ['light', 'Claro']]

export default function Settings({ onClose }: { onClose: () => void }) {
  const [appearance, setAppearance] = useState(() => readAppearance(localStorage))
  const [volume, setVolume] = useState(() => Math.round(sfx.getVolume() * 100))
  const [isMuted, setIsMuted] = useState(() => sfx.isMuted())

  const change = (changes: Partial<Appearance>) => {
    const next = { ...appearance, ...changes }
    setAppearance(next)
    saveAppearance(next)
  }

  const mute = (next: boolean) => {
    setIsMuted(next)
    sfx.setMuted(next)
  }

  const changeVolume = (next: number) => {
    setVolume(next)
    sfx.setVolume(next / 100)
    if (next > 0 && isMuted) mute(false)
  }

  return (
    <Modal isOpen onClose={onClose} title="Configurações">
      <div className={styles.settings}>
        <section>
          <h3>Aparência</h3>
          <div className="segmented" role="group" aria-label="Tema">
            {THEMES.map(([id, name]) => <button key={id} type="button" className={appearance.theme === id ? 'is-on' : ''} aria-pressed={appearance.theme === id} onClick={() => change({ theme: id })}>{name}</button>)}
          </div>
          <div className={styles.accents} role="group" aria-label="Cor de destaque">
            {ACCENTS.map(({ id, name, color }) => (
              <button key={id} type="button" aria-pressed={appearance.accent === id} onClick={() => change({ accent: id })}>
                <Glyph name="d20" size={30} color={color} /> {name}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>Efeitos sonoros</h3>
          <div className={styles.row}>
            <label>
              <span className="input-label">Volume: {volume}%</span>
              <input type="range" min={0} max={100} value={volume} onChange={event => changeVolume(Number(event.target.value))} onPointerUp={() => playSound('notification')} />
            </label>
            <button type="button" className="btn btn-secondary" aria-pressed={isMuted} onClick={() => mute(!isMuted)}>
              <Glyph name={isMuted ? 'mudo' : 'som'} size={18} /> {isMuted ? 'Ligar som' : 'Silenciar'}
            </button>
          </div>
        </section>
        <section className={styles.row}>
          <span>Algum painel saiu do lugar?</span>
          <button type="button" className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('vtt:reset_panels'))}>Arrumar a mesa</button>
        </section>
      </div>
    </Modal>
  )
}
