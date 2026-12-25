import { useEffect, useState } from 'react'
import { SyncStatusLine } from '../sync/SyncNotice.tsx'
import sheet from '../catalog/Sheet.module.css'
import styles from './ServerPage.module.css'

interface Copy {
  filename: string
  modified_at: string
  size_kb: number
}

const UNAVAILABLE = 'O servidor não respondeu. Para guardar a campanha, use Exportar campanha, na tela Campanha.'

async function fetchCopies(): Promise<Copy[]> {
  const response = await fetch('/api/engine/storage/backups')
  if (!response.ok) throw new Error(UNAVAILABLE)
  const data: unknown = await response.json()
  return Array.isArray(data) ? data : []
}

export default function ServerCopies() {
  const [copies, setCopies] = useState<Copy[] | null>(null)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    fetchCopies()
      .then(list => { if (active) setCopies(list) })
      .catch(() => { if (active) setMessage(UNAVAILABLE) })
    return () => { active = false }
  }, [])

  async function save() {
    setSaving(true)
    try {
      const response = await fetch('/api/engine/storage/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: 'coalizao', campaign_name: 'Coalizão' }),
      })
      if (!response.ok) throw new Error(UNAVAILABLE)
      setCopies(await fetchCopies())
      setMessage('Cópia criada.')
    } catch {
      setMessage('Não consegui criar a cópia. Confira se o servidor está ligado.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.connection}>
      <SyncStatusLine />
      <p>O botão abaixo guarda o catálogo e as gravações do servidor. A campanha tem as próprias cópias, uma por dia, na pasta data/copias.</p>
      {message && <p role="status">{message}</p>}
      {copies && (
        <>
          <div className={styles.buttons}>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => { void save() }}>
              {saving ? 'Salvando' : 'Criar cópia agora'}
            </button>
          </div>
          <ul className={sheet.lines}>
            {copies.map(copy => <li key={copy.filename}><strong>{copy.filename}</strong><span>{copy.modified_at}, {copy.size_kb} KB</span></li>)}
          </ul>
        </>
      )}
    </div>
  )
}
