/**
 * ServerContext.jsx — Host-side WebSocket connection to VTP server.
 *
 * Supports two modes:
 *  - Local (Fase 7A): connects to ws://localhost:{port}, server runs on host's machine
 *  - Relay (Fase 7B): connects to wss://{relay-host}, server runs in the cloud
 *
 * Responsibilities:
 *  - Maintain the WebSocket connection (local or relay)
 *  - Expose session code, connected players, and connection status
 *  - Provide broadcast() to send game events to all connected players
 */
/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react'
import { useWebSocket, WS_STATUS } from '@shared/hooks/useWebSocket.js'
import { useLocalStorage } from '@shared/hooks/index.js'
import { findServer, socketUrl } from '@client/serverAddress.ts'

const ServerContext = createContext(/** @type {any} */ (null))

// Same charset as server/sessionManager.js — used for local code generation in relay mode
const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function generateLocalCode(length = 6) {
  let code = ''
  for (let i = 0; i < length; i++) {
    code += CHARSET[Math.floor(Math.random() * CHARSET.length)]
  }
  return code
}

const pageServer = findServer(window.location)

function localServerUrl(port) {
  return socketUrl({ ...pageServer, port: String(port || pageServer.port) })
}

export function ServerProvider({ children }) {
  const [chosenPort, setServerPort] = useLocalStorage('vtp_server_port_choice', null)
  const serverPort = chosenPort || Number(pageServer.port)
  const [relayUrl,   setRelayUrl]   = useLocalStorage('vtp_relayUrl',   '')
  const [relayMode,  setRelayMode]  = useLocalStorage('vtp_relayMode',  false)
  const [customServerUrl, setCustomServerUrl] = useLocalStorage('vtt_custom_server_url', '')

  const [wsUrl, setWsUrl]               = useState(() => {
    if (!relayMode) {
      return customServerUrl ? customServerUrl : localServerUrl(chosenPort)
    }
    return null
  })
  const [sessionCode, setSessionCode]   = useState('')
  const [serverIps, setServerIps]       = useState([])
  const [players, setPlayers]           = useState([])

  // Code we want to request on the next host_hello (used in relay mode to keep
  // the same code across reconnects, or after requestNewCode())
  const requestedCodeRef = useRef(null)
  const hostTokenRef = useRef(null)
  const sendRef = useRef(null)
  const [authorized, setAuthorized] = useState(false)
  const [authError, setAuthError] = useState('')
  const [masterPassword, setMasterPasswordState] = useState(() => sessionStorage.getItem('vtp_masterPassword') || '')

  const sayHello = useCallback((password) => {
    const payload = {}
    if (requestedCodeRef.current) payload.sessionCode = requestedCodeRef.current
    if (hostTokenRef.current) payload.hostToken = hostTokenRef.current
    if (password) payload.masterPassword = password
    sendRef.current?.('host_hello', payload)
  }, [])

  const handleMessage = useCallback((msg) => {
    switch (msg.type) {
      case 'host_welcome':
        setSessionCode(msg.sessionCode)
        if (Array.isArray(msg.ips)) setServerIps(msg.ips)
        requestedCodeRef.current = msg.sessionCode
        hostTokenRef.current = msg.hostToken || null
        setAuthorized(true)
        setAuthError('')
        break
      case 'error':
        if (msg.code === 'host_auth_failed') {
          setAuthError(msg.message)
        } else if (msg.code === 'room_taken') {
          requestedCodeRef.current = null
          hostTokenRef.current = null
          sayHello()
        } else {
          console.error('[Servidor]', msg.message)
        }
        break
      case 'code_changed':
        setSessionCode(msg.sessionCode)
        requestedCodeRef.current = msg.sessionCode
        break
      case 'player_joined':
        setPlayers(prev => {
          if (prev.some(p => p.id === msg.playerId)) return prev
          return [...prev, { name: msg.playerName, id: msg.playerId }]
        })
        window.dispatchEvent(new CustomEvent('vtp:player_joined', { detail: msg }))
        break
      case 'player_left':
        setPlayers(prev => prev.filter(p => p.id !== msg.playerId))
        break
      case 'dice_roll':
      case 'player_dice':
        // Dispatched so components can listen via window.addEventListener('vtp:dice_roll' / 'vtp:player_dice', ...)
        window.dispatchEvent(new CustomEvent('vtp:dice_roll', { detail: msg }))
        window.dispatchEvent(new CustomEvent('vtp:player_dice', { detail: msg }))
        break
      case 'token_move':
        window.dispatchEvent(new CustomEvent('vtp:token_move', { detail: msg }))
        break
      case 'combat_event':
        window.dispatchEvent(new CustomEvent('vtp:combat_event', { detail: msg }))
        break
      case 'chat_message':
        window.dispatchEvent(new CustomEvent('vtp:chat_message', { detail: msg }))
        break
      case 'map_ping':
        window.dispatchEvent(new CustomEvent('vtp:map_ping', { detail: msg }))
        break
      case 'notes_received':
      case 'player_notes':
        window.dispatchEvent(new CustomEvent('vtp:player_notes', { detail: msg }))
        break
      default:
        break
    }
  }, [sayHello])

  const { status: socketStatus, send, disconnect } = useWebSocket(wsUrl, handleMessage)
  const isOpen = socketStatus === WS_STATUS.CONNECTED
  const status = isOpen && !authorized
    ? (authError ? WS_STATUS.ERROR : WS_STATUS.CONNECTING)
    : socketStatus

  useEffect(() => { sendRef.current = send }, [send])

  const prevStatus = useRef(WS_STATUS.DISCONNECTED)
  useEffect(() => {
    if (isOpen && prevStatus.current !== WS_STATUS.CONNECTED) {
      sayHello(masterPassword)
    }
    if (!isOpen && prevStatus.current === WS_STATUS.CONNECTED) {
      queueMicrotask(() => {
        setAuthorized(false)
        setPlayers([])
      })
    }
    prevStatus.current = socketStatus
  }, [isOpen, socketStatus, sayHello, masterPassword])

  const submitMasterPassword = useCallback((password) => {
    sessionStorage.setItem('vtp_masterPassword', password)
    setMasterPasswordState(password)
    setAuthError('')
    sayHello(password)
  }, [sayHello])

  // ── Public API ─────────────────────────────────────────────────────────────────

  /** Connect to local server (Fase 7A) */
  const connect = useCallback((port = serverPort) => {
    requestedCodeRef.current = null
    hostTokenRef.current = null
    const url = customServerUrl ? customServerUrl : localServerUrl(port)
    setWsUrl(url)
    setPlayers([])
    setSessionCode('')
  }, [serverPort, customServerUrl])

  /** Connect to relay server (Fase 7B) */
  const connectViaRelay = useCallback((url = relayUrl) => {
    if (!url?.trim()) return
    // On first relay connect, let relay generate a code.
    // On reconnect, requestedCodeRef keeps the existing code.
    setWsUrl(url.trim())
    setPlayers([])
    setSessionCode('')
  }, [relayUrl])

  const disconnectServer = useCallback(() => {
    disconnect()
    setWsUrl(null)
    setPlayers([])
    setSessionCode('')
    requestedCodeRef.current = null
    hostTokenRef.current = null
  }, [disconnect])

  /**
   * Broadcast a game event to all connected players.
   * type: 'map_update' | 'entity_update' | 'turn_change' | 'combat_event' | 'game_state_update' | 'roster_update'
   */
  const broadcast = useCallback((type, data) => {
    if (data && typeof data === 'object' && !Array.isArray(data) && ('characters' in data || 'data' in data)) {
      return send(type, data)
    }
    return send(type, { data })
  }, [send])

  /**
   * Request a new session code.
   * - Local mode: new_code_request to the local server
   * - Relay mode: generate code locally, update requestedCodeRef, and reconnect
   */
  const requestNewCode = useCallback(() => {
    if (relayMode) {
      const newCode = generateLocalCode()
      requestedCodeRef.current = newCode
      hostTokenRef.current = null
      // Reconnect with new code by setting wsUrl to same value (triggers reconnect via disconnect)
      const currentUrl = wsUrl
      disconnect()
      setWsUrl(null)
      setTimeout(() => {
        setPlayers([])
        setSessionCode('')
        setWsUrl(currentUrl)
      }, 300)
    } else {
      send('new_code_request')
    }
  }, [relayMode, wsUrl, disconnect, send])

  return (
    <ServerContext.Provider value={{
      status,
      serverOnline: status === WS_STATUS.CONNECTED,
      wsUrl,
      sessionCode,
      serverIps,
      players,
      // Local mode
      authError,
      submitMasterPassword,
      serverPort,
      setServerPort,
      customServerUrl,
      setCustomServerUrl,
      connect,
      // Relay mode
      relayMode,
      setRelayMode,
      relayUrl,
      setRelayUrl,
      connectViaRelay,
      // Shared
      disconnect: disconnectServer,
      broadcast,
      requestNewCode,
    }}>
      {children}
    </ServerContext.Provider>
  )
}

export function useServer() {
  const ctx = useContext(ServerContext)
  if (!ctx) throw new Error('useServer must be used inside <ServerProvider>')
  return ctx
}
