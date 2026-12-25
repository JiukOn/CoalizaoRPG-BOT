import { useCallback, useEffect, useRef, useState } from 'react'

const BASE_DELAY_MS = 1500
const MAX_DELAY_MS = 30000
const FATAL_CODES = new Set(['wrong_password'])

export function usePlayerConnection(session, onResync) {
  const [ws, setWs] = useState(session.ws)
  const [status, setStatus] = useState('connected')
  const onResyncRef = useRef(onResync)
  const resumeTokenRef = useRef(session.resumeToken)
  const leavingRef = useRef(false)

  useEffect(() => { onResyncRef.current = onResync }, [onResync])

  useEffect(() => {
    let socket = null
    let timer = null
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
      socket = new WebSocket(session.wsUrl)
      const current = socket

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
      current.onmessage = (evt) => {
        if (joined) return
        let msg
        try { msg = JSON.parse(evt.data) } catch { return }
        if (msg.type === 'welcome') {
          joined = true
          resumeTokenRef.current = msg.resumeToken
          setWs(current)
          setStatus('connected')
          onResyncRef.current?.(msg)
        } else if (msg.type === 'error') {
          fatal = FATAL_CODES.has(msg.code)
          current.close()
        }
      }
      current.onclose = () => {
        if (joined || stopped) return
        if (fatal) setStatus('error')
        else schedule()
      }
    }

    const active = ws
    active.addEventListener('close', schedule)
    if (active.readyState === WebSocket.CLOSED) schedule()

    return () => {
      stopped = true
      clearTimeout(timer)
      active.removeEventListener('close', schedule)
      if (socket && socket.readyState === WebSocket.CONNECTING) socket.close()
    }
  }, [ws, session])

  const leave = useCallback(() => {
    leavingRef.current = true
    ws?.close()
  }, [ws])

  return { ws, status, leave }
}
