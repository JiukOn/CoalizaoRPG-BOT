import { useState } from 'react'
import Modal from '../../ui/Modal.tsx'
import { Glyph } from '../../ui/Glyph.tsx'
import { BIOMES, WEATHERS } from './biomes.ts'
import styles from './Map.module.css'

interface Props {
  weather: string
  onWeather: (weather: string) => void
  onAnnounce: (message: string) => void
  onClose: () => void
}

export default function WeatherWindow({ weather, onWeather, onAnnounce, onClose }: Props) {
  const [biome, setBiome] = useState('')

  const announce = () => {
    onAnnounce(`O grupo chegou: **${biome}**.`)
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Clima e biomas">
      <div className={styles.form}>
        <div>
          <span className="input-label">Clima deste mapa</span>
          <div className={styles.choices}>
            {WEATHERS.map(({ id, label, icon }) => (
              <button key={id} type="button" className={`rail-choice ${weather === id ? 'is-on' : ''}`} aria-pressed={weather === id} onClick={() => onWeather(id)}><Glyph name={icon} size={20} /> {label}</button>
            ))}
          </div>
        </div>
        <div>
          <span className="input-label">Bioma da cena</span>
          <div className={styles.choices}>
            {BIOMES.map(({ id, name }) => (
              <button key={id} type="button" className={`rail-choice ${biome === name ? 'is-on' : ''}`} aria-pressed={biome === name} onClick={() => setBiome(name)}>{name}</button>
            ))}
          </div>
        </div>
        <div className={styles.buttons}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
          <button type="button" className="btn btn-primary" disabled={!biome} onClick={announce}>Anunciar bioma</button>
        </div>
      </div>
    </Modal>
  )
}
