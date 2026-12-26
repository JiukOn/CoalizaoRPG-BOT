import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerSession, TableSnapshot } from './session.ts'

export type ConnectionStatus = 'connected' | 'reconnecting' | 'error'

const BASE_DELAY_MS = 1500
const MAX_DELAY_MS = 30000

export function useConnection(session: PlayerSession, onResync: (snapshot: TableSnapshot) => void) {
  const [ws, setWs] = useState(session.ws)
  const [status, setStatus] = useState<ConnectionStatus>('connected')
  const onResyncRef = useRef(onResync)
  const resumeTokenRef = useRef(session.resumeToken)
  const leavingRef = useRef(false)

  useEffect(() => { onResyncRef.current = onResync }, [onResync])

  useEffect(() => {
    let socket: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = BASE_DELAY_MS
    let stopped = false

    const schedule = () => {
      if (stopped || leavingRef.current) return
      setStatus('reconnecting')
      timer = setTimeout(connect, delay)
      delay = Math.min(delay * 1.6, MAX_DELAY_MS)
    }

    const connect = () => {
      let joined = false
      let fatal = false
      const current = new WebSocket(session.wsUrl)
      socket = current

      current.onopen = () => {
        current.send(JSON.stringify({
          type: 'join',
          playerName: session.playerName,
          campaignCode: session.campaignCode,
          characterId: session.characterId ?? undefined,
          characterPassword: session.characterPassword || undefined,
          resumeToken: resumeTokenRef.current || undefined,
        }))
      }
      current.onmessage = ({ data }) => {
        if (joined) return
        const message = JSON.parse(data)
        if (message.type === 'welcome') {
          joined = true
          resumeTokenRef.current = message.resumeToken
          setWs(current)
          setStatus('connected')
          onResyncRef.current(message)
        } else if (message.type === 'error') {
          fatal = message.code === 'wrong_password'
          current.close()
        }
      }
      current.onclose = () => {
        if (joined || stopped) return
        if (fatal) setStatus('error')
        else schedule()
      }
    }

    ws.addEventListener('close', schedule)
    if (ws.readyState === WebSocket.CLOSED) schedule()

    return () => {
      stopped = true
      clearTimeout(timer)
      ws.removeEventListener('close', schedule)
      if (socket?.readyState === WebSocket.CONNECTING) socket.close()
    }
  }, [ws, session])

  const leave = useCallback(() => {
    leavingRef.current = true
    ws.close()
  }, [ws])

  return { ws, status, leave }
}
