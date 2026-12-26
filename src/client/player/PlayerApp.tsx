import { useState } from 'react'
import { LanguageProvider } from '@shared/context/LanguageContext.jsx'
import { ThemeProvider } from '@shared/context/ThemeContext.jsx'
import Login from './Login.tsx'
import PlayerScreen from './PlayerScreen.tsx'
import type { PlayerSession } from './session.ts'

export default function PlayerApp() {
  const [session, setSession] = useState<PlayerSession | null>(null)
  return (
    <ThemeProvider>
      <LanguageProvider>
        {session ? <PlayerScreen session={session} onDisconnect={() => setSession(null)} /> : <Login onConnect={setSession} />}
      </LanguageProvider>
    </ThemeProvider>
  )
}
