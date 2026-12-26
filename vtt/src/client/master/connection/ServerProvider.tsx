import type { CombateFeito, FichaDaMesa, FichasDoBot, NomesDoCatalogo } from '@coalizao/compartilhado/mensagens.ts'
import type { ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DiscordStatus } from '../../../protocol/discord.ts'
import type { InternetStatus } from '../../../protocol/internet.ts'
import { reportToTable } from '../../errorLog.ts'
import { applyMapPatch, type MapPatch, type MapState } from '../../../rules/mapPatch.ts'
import { useWakeLock } from '../../useWakeLock.ts'
import { findServer, socketUrl } from '../../serverAddress.ts'
import { keepMasterPassword, readMasterPassword } from './masterPassword.ts'
import { connect, type Connection, type ServerMessage, type SocketStatus } from './socket.ts'
import { ServerContext, type Broadcast, type ConnectedPlayer, type RollRequests, type Server, type ServerStatus } from './useServer.ts'

const CLOSED = 0
const NO_REQUESTS: RollRequests = { requests: [], problem: '' }
const NO_INTERNET: InternetStatus = { state: 'closed' }
const NO_DISCORD: DiscordStatus = { isPaired: false, isBotHere: false, opensInternet: false }
const TABLE_EVENTS = new Set(['dice_roll', 'token_move', 'combat_event', 'chat_message', 'map_ping', 'bot_ficha_mudar', 'bot_resposta', 'bot_combate_pedir'])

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
  const [internet, setInternet] = useState(NO_INTERNET)
  const [discord, setDiscord] = useState(NO_DISCORD)
  const [sheets, setSheets] = useState<FichasDoBot | null>(null)
  const [catalog, setCatalog] = useState<NomesDoCatalogo | null>(null)
  const [rollRequests, setRollRequests] = useState(NO_REQUESTS)
  const connection = useRef<Connection | null>(null)
  const code = useRef('')
  const lastMap = useRef<MapState | null>(null)

  const introduce = useCallback(() => {
    const masterPassword = readMasterPassword()
    connection.current?.send('host_hello', {
      ...(code.current && { sessionCode: code.current }),
      ...(masterPassword && { masterPassword }),
    })
  }, [])

  const keepCode = useCallback((next: string) => {
    code.current = next
    setSessionCode(next)
    reportToTable(next)
  }, [])

  const receive = useCallback((message: ServerMessage) => {
    const { type } = message
    if (type === 'host_welcome') {
      const welcome = message as unknown as { sessionCode: string, ips?: string[], internet?: InternetStatus, discord?: DiscordStatus, players?: ConnectedPlayer[] }
      keepCode(welcome.sessionCode)
      setAddresses(welcome.ips ?? [])
      setPlayers(welcome.players ?? [])
      setInternet(welcome.internet ?? NO_INTERNET)
      setDiscord(welcome.discord ?? NO_DISCORD)
      setRefusal('')
      setIsMaster(true)
      if (lastMap.current) connection.current?.send('map_update', { data: lastMap.current })
    } else if (type === 'code_changed') {
      keepCode(String(message.sessionCode))
    } else if (type === 'internet_status') {
      setInternet(message.internet as InternetStatus)
    } else if (type === 'discord_status') {
      const next = message.discord as DiscordStatus
      setDiscord(next)
      if (!next.isBotHere) setSheets(null)
    } else if (type === 'bot_fichas') {
      setSheets(message as unknown as FichasDoBot)
    } else if (type === 'bot_catalogo') {
      setCatalog(message.nomes as NomesDoCatalogo | null)
    } else if (type === 'roll_requests') {
      setRollRequests(message as unknown as RollRequests)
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
      setInternet(NO_INTERNET)
      setSheets(null)
      setCatalog(null)
      setRollRequests(NO_REQUESTS)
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
    const isSent = connection.current?.send(type, message) ?? false
    if (isSent && type === 'map_update') lastMap.current = content as MapState
    if (isSent && type === 'map_patch' && lastMap.current) lastMap.current = applyMapPatch(lastMap.current, content as MapPatch)
    return isSent
  }, [])

  const sendSheet = useCallback(({ type, ...content }: FichaDaMesa) => connection.current?.send(type, content) ?? false, [])

  const answerBattle = useCallback(({ type, ...content }: CombateFeito) => connection.current?.send(type, content) ?? false, [])

  const publishStory = useCallback((texto: string) => connection.current?.send('bot_resumo', { texto }) ?? false, [])

  const sendCommand = useCallback((command: ComandoDoBot) => connection.current?.send('bot_perguntar', command) ?? false, [])

  useWakeLock(players.length > 0 || internet.state === 'open')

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
    close: () => {
      connection.current?.send('internet_close')
      setAttempt(CLOSED)
    },
    enter: password => {
      keepMasterPassword(password)
      setRefusal('')
      introduce()
    },
    renewCode: () => { connection.current?.send('new_code_request') },
    internet,
    openInternet: () => { connection.current?.send('internet_open') },
    closeInternet: () => { connection.current?.send('internet_close') },
    discord,
    pairDiscord: code => { connection.current?.send('discord_pair', { code }) },
    unpairDiscord: () => { connection.current?.send('discord_unpair') },
    setDiscordOpensInternet: isOn => { connection.current?.send('discord_opens_internet', { isOn }) },
    sheets,
    sendSheet,
    answerBattle,
    publishStory,
    catalog,
    rollRequests,
    sendCommand,
    broadcast,
  }), [status, sessionCode, addresses, players, refusal, internet, discord, sheets, catalog, rollRequests, sendSheet, answerBattle, publishStory, sendCommand, broadcast, introduce])

  return <ServerContext.Provider value={server}>{children}</ServerContext.Provider>
}
