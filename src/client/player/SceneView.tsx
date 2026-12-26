import DialogLayer from '@shared/components/DialogLayer.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import styles from './Reveal.module.css'

export interface Scene {
  title: string
  subtitle?: string
  imageUrl?: string
  description?: string
}

interface Props {
  scene: Scene
  onClose: () => void
}

const LAYER = { background: 'rgba(18, 10, 14, 0.96)' }

export default function SceneView({ scene: { title, subtitle, imageUrl, description }, onClose }: Props) {
  return (
    <DialogLayer label={title} onClose={onClose} style={LAYER}>
      <div className={styles.scene}>
        <header>
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar"><Glyph name="fechar" size={18} /></button>
        </header>
        {imageUrl && <img src={imageUrl} alt={title} />}
        {description && <p className={styles.text}>{description}</p>}
      </div>
    </DialogLayer>
  )
}
