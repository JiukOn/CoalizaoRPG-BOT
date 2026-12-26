import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { findServer, socketUrl } from '../../serverAddress.ts'
import { connect, type Connection, type ServerMessage, type SocketStatus } from './socket.ts'
import { ServerContext, type Broadcast, type ConnectedPlayer, type Server, type ServerStatus } from './useServer.ts'

const CLOSED = 0
const PASSWORD_KEY = 'vtp_masterPassword'
const TABLE_EVENTS = new Set(['dice_roll', 'token_move', 'combat_event', 'chat_message', 'map_ping'])

const url = socketUrl(findServer(window.location))

function readStatus(socket: SocketStatus, isMaster: boolean, refusal: string): ServerStatus {
  if (socket !== 'open') return socket
  if (isMaster) return 'online'
  return refusal ? 'refused' : 'connecting'
}

export default function ServerProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(1)
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting')
  const [isMaster, setIsMaster] = useState(false)
  const [refusal, setRefusal] = useState('')
  const [sessionCode, setSessionCode] = useState('')
  const [addresses, setAddresses] = useState<string[]>([])
  const [players, setPlayers] = useState<ConnectedPlayer[]>([])
  const connection = useRef<Connection | null>(null)
  const code = useRef('')

  const introduce = useCallback(() => {
    const masterPassword = sessionStorage.getItem(PASSWORD_KEY)
    connection.current?.send('host_hello', {
      ...(code.current && { sessionCode: code.current }),
      ...(masterPassword && { masterPassword }),
    })
  }, [])

  const keepCode = useCallback((next: string) => {
    code.current = next
    setSessionCode(next)
  }, [])

  const receive = useCallback((message: ServerMessage) => {
    const { type } = message
    if (type === 'host_welcome') {
      const welcome = message as unknown as { sessionCode: string, ips?: string[], players?: ConnectedPlayer[] }
      keepCode(welcome.sessionCode)
      setAddresses(welcome.ips ?? [])
      setPlayers(welcome.players ?? [])
      setRefusal('')
      setIsMaster(true)
    } else if (type === 'code_changed') {
      keepCode(String(message.sessionCode))
    } else if (type === 'player_joined') {
      const joined = { id: String(message.playerId), name: String(message.playerName) }
      setPlayers(current => [...current.filter(({ id }) => id !== joined.id), joined])
    } else if (type === 'player_left') {
      setPlayers(current => current.filter(({ id }) => id !== message.playerId))
    } else if (type === 'error') {
      if (message.code === 'host_auth_failed') setRefusal(String(message.message))
      else console.error('[Servidor]', message.message)
    } else if (TABLE_EVENTS.has(type)) {
      window.dispatchEvent(new CustomEvent(`vtp:${type}`, { detail: message }))
    }
  }, [keepCode])

  useEffect(() => {
    if (attempt === CLOSED) return
    let isCurrent = true
    const leave = () => {
      setIsMaster(false)
      setPlayers([])
    }
    queueMicrotask(() => {
      if (!isCurrent) return
      connection.current = connect(url, {
        onMessage: receive,
        onStatus: status => {
          setSocketStatus(status)
          if (status === 'open') introduce()
          else leave()
        },
      })
    })
    return () => {
      isCurrent = false
      connection.current?.close()
      connection.current = null
      setSocketStatus('closed')
      leave()
    }
  }, [attempt, receive, introduce])

  const broadcast = useCallback<Broadcast>((type, content) => {
    const message = type === 'roster_update' ? content : { data: content }
    return connection.current?.send(type, message) ?? false
  }, [])

  const status = readStatus(socketStatus, isMaster, refusal)
  const server = useMemo<Server>(() => ({
    status,
    isOnline: status === 'online',
    url,
    sessionCode,
    addresses,
    players,
    refusal,
    open: () => {
      setRefusal('')
      setAttempt(Date.now())
    },
    close: () => setAttempt(CLOSED),
    enter: password => {
      sessionStorage.setItem(PASSWORD_KEY, password)
      setRefusal('')
      introduce()
    },
    renewCode: () => { connection.current?.send('new_code_request') },
    broadcast,
  }), [status, sessionCode, addresses, players, refusal, broadcast, introduce])

  return <ServerContext.Provider value={server}>{children}</ServerContext.Provider>
}
