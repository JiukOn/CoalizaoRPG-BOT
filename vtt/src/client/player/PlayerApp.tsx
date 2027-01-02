import { useState } from 'react'
import { reportToTable } from '../errorLog.ts'
import { forgetEntry } from './login.ts'
import Login from './Login.tsx'
import PlayerScreen from './PlayerScreen.tsx'
import type { PlayerSession } from './session.ts'

export default function PlayerApp() {
  const [session, setSession] = useState<PlayerSession | null>(null)
  const [hasLeft, setHasLeft] = useState(false)
  const connect = (next: PlayerSession) => {
    reportToTable(next.campaignCode)
    setSession(next)
  }
  const disconnect = () => {
    forgetEntry()
    setHasLeft(true)
    setSession(null)
  }

  return session ? <PlayerScreen session={session} onDisconnect={disconnect} /> : <Login entersAlone={!hasLeft} onConnect={connect} />
}
