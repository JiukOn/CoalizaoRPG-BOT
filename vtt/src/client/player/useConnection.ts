import { useCallback, useEffect, useRef, useState } from 'react'
import { onWake, watchLiveness } from '../liveness.ts'
import { holdMessages, readMessage } from './inbox.ts'
import { keepPass } from './login.ts'
import type { PlayerSession, TableSnapshot } from './session.ts'

export type ConnectionStatus = 'connected' | 'reconnecting' | 'error'

const BASE_DELAY_MS = 1500
const MAX_DELAY_MS = 15_000
const ANSWER_LIMIT_MS = 10_000

type Answer =
  | { type: 'welcome', resumeToken?: string, pass?: string } & TableSnapshot
  | { type: 'error', code?: string, message?: string }

export function useConnection(session: PlayerSession, onResync: (snapshot: TableSnapshot) => void) {
  const [ws, setWs] = useState(session.ws)
  const [status, setStatus] = useState<ConnectionStatus>('connected')
  const [problem, setProblem] = useState('')
  const onResyncRef = useRef(onResync)
  const resumeTokenRef = useRef(session.resumeToken)
  const passRef = useRef(session.pass)
  const leavingRef = useRef(false)
  const hurryRef = useRef(() => {})

  useEffect(() => { onResyncRef.current = onResync }, [onResync])

  useEffect(() => {
    let socket: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = BASE_DELAY_MS
    let isOver = false

    const schedule = () => {
      if (isOver || leavingRef.current) return
      clearTimeout(timer)
      setStatus('reconnecting')
      timer = setTimeout(connect, delay)
      delay = Math.min(delay * 1.6, MAX_DELAY_MS)
    }

    const connect = () => {
      timer = undefined
      let isDone = false
      const current = new WebSocket(session.wsUrl)
      socket = current

      const giveUp = (refusal = '') => {
        if (isDone) return
        isDone = true
        clearTimeout(limit)
        current.close()
        if (!isOver) setProblem(refusal)
        schedule()
      }
      const limit = setTimeout(giveUp, ANSWER_LIMIT_MS)

      current.onopen = () => {
        current.send(JSON.stringify({
          type: 'join',
          campaignCode: session.campaignCode,
          resumeToken: resumeTokenRef.current || undefined,
          pass: passRef.current,
        }))
      }
      current.onmessage = ({ data }) => {
        if (isDone || isOver) return
        const message = readMessage<Answer>(data, session.wsUrl)
        if (message.type === 'welcome') {
          isDone = true
          clearTimeout(limit)
          current.onmessage = current.onclose = null
          holdMessages(current)
          resumeTokenRef.current = message.resumeToken
          if (message.pass) {
            passRef.current = message.pass
            keepPass(message.pass)
          }
          setWs(current)
          setStatus('connected')
          setProblem('')
          onResyncRef.current(message)
        } else if (message.type === 'error' && message.code === 'invalid_ticket') {
          isDone = true
          clearTimeout(limit)
          current.close()
          setProblem(message.message ?? '')
          setStatus('error')
        } else if (message.type === 'error') {
          giveUp(message.message)
        }
      }
      current.onclose = () => giveUp()
    }

    const drop = () => {
      stopWatching()
      ws.removeEventListener('close', drop)
      ws.close()
      schedule()
    }
    const hurry = () => {
      if (timer === undefined) return
      clearTimeout(timer)
      delay = BASE_DELAY_MS
      connect()
    }

    ws.addEventListener('close', drop)
    const stopWatching = watchLiveness(ws, drop)
    const ignoreWake = onWake(hurry)
    hurryRef.current = hurry
    if (ws.readyState === WebSocket.CLOSED) drop()

    return () => {
      isOver = true
      clearTimeout(timer)
      stopWatching()
      ignoreWake()
      ws.removeEventListener('close', drop)
      if (socket?.readyState === WebSocket.CONNECTING) socket.close()
    }
  }, [ws, session])

  const leave = useCallback(() => {
    leavingRef.current = true
    ws.close()
  }, [ws])
  const retry = useCallback(() => hurryRef.current(), [])

  return { ws, status, problem, retry, leave }
}
