import { useState } from 'react'
import { compressToWebP } from '@shared/utils/imageCompressor.js'
import styles from './Story.module.css'

interface Props {
  label: string
  image: string | null | undefined
  maxWidth: number
  maxHeight: number
  onChange: (image: string | null) => void
}

export default function ImageField({ label, image, maxWidth, maxHeight, onChange }: Props) {
  const [failed, setFailed] = useState(false)

  const read = async (file: File) => {
    try {
      onChange(await compressToWebP(file, { maxWidth, maxHeight, quality: 0.8 }))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className={styles.image}>
      <label>
        <span className="input-label">{label}</span>
        <input className="input" type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; if (file) void read(file) }} />
      </label>
      {failed && <p role="alert" className={styles.alert}>Não consegui abrir essa imagem. Tente um arquivo PNG, JPG ou WebP.</p>}
      {image && (
        <>
          <img src={image} alt="" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Tirar a imagem</button>
        </>
      )}
    </div>
  )
}
