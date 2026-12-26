import { useState, type ReactNode } from 'react'
import { compressToWebP } from '@shared/utils/imageCompressor.js'

interface Props {
  className: string
  children: ReactNode
  onPick: (picture: string) => void
}

const LIMITS = { maxWidth: 3000, maxHeight: 3000, quality: 0.8 }

export default function PictureInput({ className, children, onPick }: Props) {
  const [failed, setFailed] = useState(false)

  const read = async (file: File) => {
    try {
      onPick(await compressToWebP(file, LIMITS))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      <label className={className}>
        <input
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void read(file)
          }}
        />
        {children}
      </label>
      {failed && <p role="alert">Não consegui abrir essa imagem. Tente um arquivo PNG, JPG ou WebP.</p>}
    </>
  )
}
