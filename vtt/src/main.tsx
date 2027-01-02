import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary from './client/ui/ErrorBoundary.tsx'
import PanelsProvider from './client/ui/PanelsProvider.tsx'
import { db } from './client/master/database/database.ts'
import { removeGeneratedBeings } from './client/master/database/oldGenerator.ts'
import { seedDatabase } from './client/master/database/seed.ts'
import { watchErrors } from './client/errorLog.ts'
import './client/styles/index.css'
import './client/styles/layout.css'
import { restoreAppearance } from './client/appearance.ts'
import InternetNotice from './client/master/connection/InternetNotice.tsx'
import ServerProvider from './client/master/connection/ServerProvider.tsx'
import MasterScreen from './client/master/MasterScreen.tsx'
import StorageNotice from './client/master/StorageNotice.tsx'
import CampaignChoice from './client/master/sync/CampaignChoice.tsx'
import { keepCampaignSaved, loadCampaign } from './client/master/sync/campaignSync.ts'
import SyncNotice from './client/master/sync/SyncNotice.tsx'
import PlayerApp from './client/player/PlayerApp.tsx'

const isPlayerPage = () => window.location.hash.startsWith('#/player')

function MasterApp() {
  return (
    <ServerProvider>
      <PanelsProvider storageKey="vtt_paineis_mestre">
        <MasterScreen />
        <SyncNotice />
        <InternetNotice />
        <StorageNotice />
      </PanelsProvider>
    </ServerProvider>
  )
}

function LoadFailed() {
  return (
    <main className="modal" style={{ margin: '15vh auto', maxWidth: 480 }}>
      <h1>Não consegui abrir a campanha</h1>
      <p>Nada foi apagado. Confira se o servidor está ligado e tente de novo.</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
    </main>
  )
}

function Root() {
  const [isPlayer] = useState(isPlayerPage)

  useEffect(() => {
    const reloadOnSwitch = () => { if (isPlayerPage() !== isPlayer) window.location.reload() }
    window.addEventListener('hashchange', reloadOnSwitch)
    return () => window.removeEventListener('hashchange', reloadOnSwitch)
  }, [isPlayer])

  return isPlayer ? <PlayerApp /> : <MasterApp />
}

const root = createRoot(document.getElementById('root')!)

async function prepareMaster(): Promise<boolean> {
  let sendAll = false
  try {
    ({ sendAll } = await loadCampaign(db, (server, browser) => new Promise(resolve => {
      root.render(<CampaignChoice server={server} browser={browser} onChoose={resolve} />)
    })))
  } catch (error) {
    console.error('[Campanha] Não consegui abrir a campanha do servidor:', error)
    root.render(<LoadFailed />)
    return false
  }
  const saver = keepCampaignSaved(db)
  removeGeneratedBeings(localStorage)
  await seedDatabase()
  saver.start(sendAll)
  return true
}

async function start() {
  watchErrors()
  restoreAppearance()
  if (!isPlayerPage() && !await prepareMaster()) return
  restoreAppearance()
  root.render(<StrictMode><ErrorBoundary><Root /></ErrorBoundary></StrictMode>)
}

void start()
