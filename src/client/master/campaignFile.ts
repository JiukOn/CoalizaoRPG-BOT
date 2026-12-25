import type { Dexie } from 'dexie'
import { createBackup, describeBackup, parseBackup, restoreBackup } from './campaignBackup.ts'

const PENDING_SAVE_MS = 1200
const RELEASE_URL_MS = 60_000

function waitForPendingSaves(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, PENDING_SAVE_MS))
}

async function downloadCurrent(db: Dexie, prefix: string): Promise<void> {
  const backup = await createBackup(db, localStorage)
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${prefix}_${backup.exportedAt.slice(0, 19).replaceAll(':', '-')}.coalizao`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_URL_MS)
}

export async function exportCampaignFile(db: Dexie): Promise<void> {
  await waitForPendingSaves()
  await downloadCurrent(db, 'campanha')
}

export async function restoreCampaignFile(db: Dexie, file: File): Promise<void> {
  const parsed = parseBackup(await file.text())
  const question = `Restaurar esta campanha?\n\n${describeBackup(parsed)}\n\nUma cópia da campanha atual será baixada antes.`
  if (!window.confirm(question)) return
  await waitForPendingSaves()
  await downloadCurrent(db, 'antes-de-restaurar')
  await waitForPendingSaves()
  await restoreBackup(db, localStorage, parsed)
  window.location.reload()
}
