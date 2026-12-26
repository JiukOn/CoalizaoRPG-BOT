import { useSyncExternalStore } from 'react'
import { syncStatus } from './campaignSync.ts'
import type { SyncStatus } from './campaignSync.ts'
import styles from './Sync.module.css'

const MESSAGES: Record<SyncStatus, string> = {
  saved: 'Campanha salva no servidor.',
  saving: 'Salvando a campanha no servidor.',
  offline: 'O servidor está desligado. A campanha está salva só neste navegador e vai para o servidor quando ele voltar.',
  browserOnly: 'A campanha está salva só neste navegador. Para guardar uma cópia, use Exportar campanha.',
  conflict: 'A campanha foi alterada em outro navegador, e o que você mudar aqui não está indo para o servidor.',
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(syncStatus.subscribe, syncStatus.get)
}

export function SyncStatusLine() {
  return <p role="status">{MESSAGES[useSyncStatus()]}</p>
}

export default function SyncNotice() {
  if (useSyncStatus() !== 'conflict') return null
  return (
    <div className={`plate ${styles.notice}`} role="alert">
      <p>{MESSAGES.conflict}</p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>Recarregar e escolher</button>
    </div>
  )
}
