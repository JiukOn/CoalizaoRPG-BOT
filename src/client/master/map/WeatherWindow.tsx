import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { BIOMES, WEATHERS, type Biome } from './biomes.ts'
import styles from './Map.module.css'

interface Props {
  weather: string
  onWeather: (weather: string) => void
  onAnnounce: (message: string) => void
  onClose: () => void
}

export default function WeatherWindow({ weather, onWeather, onAnnounce, onClose }: Props) {
  const [biome, setBiome] = useState<Biome | null>(null)

  const announce = ({ name, weather: next, description }: Biome) => {
    onWeather(next)
    onAnnounce(`O grupo chegou: **${name}**.\n${description}`)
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
            {BIOMES.map(option => (
              <button key={option.id} type="button" className={`rail-choice ${biome === option ? 'is-on' : ''}`} aria-pressed={biome === option} onClick={() => setBiome(option)}><Glyph name={option.icon} size={20} /> {option.name}</button>
            ))}
          </div>
        </div>
        {biome && <p>{biome.description}</p>}
        <div className={styles.buttons}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
          <button type="button" className="btn btn-primary" disabled={!biome} onClick={() => { if (biome) announce(biome) }}>Anunciar bioma</button>
        </div>
      </div>
    </Modal>
  )
}
