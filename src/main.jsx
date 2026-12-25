/* eslint-disable react-refresh/only-export-components */
import { StrictMode, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@master/App.jsx'
import { PanelsProvider } from '@shared/components/Panels.jsx'
import { ThemeProvider } from '@shared/context/ThemeContext.jsx'
import { LanguageProvider } from '@shared/context/LanguageContext.jsx'
import { CampaignProvider } from '@master/context/CampaignContext.jsx'
import { ServerProvider } from '@master/context/ServerContext.jsx'
import { seedDatabase } from '@services/dataSeeder.js'
import { db } from '@services/database.js'
import { keepCampaignSaved, loadCampaign } from '@client/master/sync/campaignSync.ts'
import CampaignChoice from '@client/master/sync/CampaignChoice.tsx'
import SyncNotice from '@client/master/sync/SyncNotice.tsx'
import StorageNotice from '@client/master/StorageNotice.tsx'
import { initErrorLogger } from '@shared/utils/errorLogger.js'
import PlayerLoginPage from '@player/pages/PlayerLoginPage.jsx'
import PlayerDashboard from '@player/pages/PlayerDashboard.jsx'
import ErrorBoundary from '@shared/components/ErrorBoundary.jsx'
import '@shared/styles/index.css'
import '@shared/styles/layout.css'

// ── Initialize error capture before anything else ─────────────────────────────
initErrorLogger()

// ── Simple hash router ─────────────────────────────────────────────────────────
function useHashRoute() {
  const [route, setRoute] = useState(window.location.hash || '#/')
  useEffect(() => {
    const handler = () => setRoute(window.location.hash)
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  return route
}

// ── Player app (no master-only providers needed) ──────────────────────────────
function PlayerApp() {
  const [session, setSession] = useState(null)

  if (!session) {
    return (
      <ThemeProvider>
        <LanguageProvider>
          <PlayerLoginPage onConnect={setSession} />
        </LanguageProvider>
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider>
      <LanguageProvider>
        <PlayerDashboard session={session} onDisconnect={() => setSession(null)} />
      </LanguageProvider>
    </ThemeProvider>
  )
}

// ── Master app ─────────────────────────────────────────────────────────────────
function MasterApp() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <CampaignProvider>
          <ServerProvider>
            <PanelsProvider storageKey="vtt_paineis_mestre">
              <App />
              <SyncNotice />
              <StorageNotice />
            </PanelsProvider>
          </ServerProvider>
        </CampaignProvider>
      </LanguageProvider>
    </ThemeProvider>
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

// ── Root router ────────────────────────────────────────────────────────────────
function Root() {
  const route = useHashRoute()
  const isPlayer = route.startsWith('#/player')
  const [startedAsPlayer] = useState(isPlayer)
  useEffect(() => {
    if (isPlayer !== startedAsPlayer) window.location.reload()
  }, [isPlayer, startedAsPlayer])
  if (isPlayer !== startedAsPlayer) return null
  return isPlayer ? <PlayerApp /> : <MasterApp />
}

const container = document.getElementById('root')
window.__reactRoot ??= createRoot(container)
const root = window.__reactRoot

function askWhichCampaign(server, browser) {
  return new Promise(resolve => {
    root.render(<ThemeProvider><CampaignChoice server={server} browser={browser} onChoose={resolve} /></ThemeProvider>)
  })
}

async function prepareMaster() {
  let sendAll = false
  try {
    ({ sendAll } = await loadCampaign(db, askWhichCampaign))
  } catch (error) {
    console.error('[Campanha] Não consegui abrir a campanha do servidor:', error)
    root.render(<ThemeProvider><LoadFailed /></ThemeProvider>)
    return false
  }
  const saver = keepCampaignSaved(db)
  await seedDatabase()
  saver.start(sendAll)
  return true
}

;(async () => {
  const isPlayer = window.location.hash.startsWith('#/player')
  if (!isPlayer && !await prepareMaster()) return
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </StrictMode>
  )
})()
