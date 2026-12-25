import { useEffect, useState } from 'react'
import { STORAGE_FULL_EVENT } from '@shared/utils/campaignStorage.js'
import styles from './sync/Sync.module.css'

export default function StorageNotice() {
  const [full, setFull] = useState(false)

  useEffect(() => {
    const warn = () => setFull(true)
    window.addEventListener(STORAGE_FULL_EVENT, warn)
    return () => window.removeEventListener(STORAGE_FULL_EVENT, warn)
  }, [])

  if (!full) return null
  return (
    <div className={`plate ${styles.notice}`} role="alert">
      <p>O navegador ficou sem espaço, e a última mudança não foi guardada. Apague cenas ou documentos com imagem que não usa mais.</p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setFull(false)}>Entendi</button>
    </div>
  )
}
