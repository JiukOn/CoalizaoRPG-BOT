import { useState } from 'react'
import { getEntityInitials } from '@shared/utils/entityFormatting.js'

interface Props {
  src?: string | null
  name?: string | object | null
}

export default function Portrait({ src, name }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  if (!src || failed === src) return getEntityInitials(name)
  return <img src={src} alt="" draggable={false} onError={() => setFailed(src)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
}
