import { useState } from 'react'
import { reportToTable } from '../errorLog.ts'
import Login from './Login.tsx'
import PlayerScreen from './PlayerScreen.tsx'
import type { PlayerSession } from './session.ts'

export default function PlayerApp() {
  const [session, setSession] = useState<PlayerSession | null>(null)
  const connect = (next: PlayerSession) => {
    reportToTable(next.campaignCode)
    setSession(next)
  }

  return session ? <PlayerScreen session={session} onDisconnect={() => setSession(null)} /> : <Login onConnect={connect} />
}
