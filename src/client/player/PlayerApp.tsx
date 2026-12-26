import { useState } from 'react'
import Login from './Login.tsx'
import PlayerScreen from './PlayerScreen.tsx'
import type { PlayerSession } from './session.ts'

export default function PlayerApp() {
  const [session, setSession] = useState<PlayerSession | null>(null)
  return session ? <PlayerScreen session={session} onDisconnect={() => setSession(null)} /> : <Login onConnect={setSession} />
}
