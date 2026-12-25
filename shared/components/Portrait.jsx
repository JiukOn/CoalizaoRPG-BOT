import { useState } from 'react'
import { getEntityInitials } from '../utils/entityFormatting.js'

export default function Portrait({ src, name }) {
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src || failedSrc === src) return getEntityInitials(name)
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => setFailedSrc(src)}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
    />
  )
}
