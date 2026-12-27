import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { generateUUID } from '../uuid.ts'
import type { BotAnswer } from '../../protocol/discord.ts'
import type { NomesDoCatalogo } from '@coalizao/compartilhado/mensagens.ts'
import { describeReward } from './reward.ts'
import type { AskedRoll } from '../../protocol/rollRequests.ts'
import type { ActionReport, PlayerActionInput, RestReport } from '../../protocol/playerActions.ts'
import type { Dialogue } from '../dialogue.ts'
import { ambience, type Theme } from '../sound/ambience.ts'
import { playSound } from '../sound/effects.ts'
import { music, type Mood } from '../sound/music.ts'
import type { Throw } from '../ui/DiceThrow.tsx'
import type { LogEntry } from './chat.ts'
import type { Ping } from '../map/PingLayer.tsx'
import type { Scene } from './SceneView.tsx'
import { readMessage, releaseMessages } from './inbox.ts'
import { changeTable, openTable, type PlayerSession, type TableChange } from './session.ts'
import { useConnection } from './useConnection.ts'

export interface Handout {
  id: string
  title: string
  type?: string
  content?: string
  author?: string
  image?: string | null
}

export interface AttackResult {
  hit: boolean
  damage: number
  damageFormula: string
  damageBonus: number
  defense: number
  attackTotal: number
  typeLabel: string
  summary: string
}

type ServerMessage =
  | Exclude<TableChange, { type: 'resync' | 'turn_change' }>
  | { type: 'turn_change', data: Extract<TableChange, { type: 'turn_change' }>['data'] & { currentEntityName?: string } }
  | { type: 'map_ping', data: Omit<Ping, 'startTime'> }
  | { type: 'action_result', data: ActionReport }
  | { type: 'attack_result', data: AttackResult }
  | { type: 'error', message: string }
  | { type: 'combat_event', data?: { summary?: string } }
  | { type: 'ambient_change', data?: { theme?: Theme, volume?: number } }
  | { type: 'ambient_music_change', data?: { mood?: Mood } }
  | { type: 'dice_roll', data: Throw }
  | { type: 'handout_reveal', data: Handout }
  | { type: 'scene_reveal', data: Scene }
  | { type: 'award_xp', data: { amount: number, reason?: string } }
  | { type: 'sheet_reward', data: { xp: number, money: number } }
  | { type: 'npc_dialogue', data?: Dialogue } & Partial<Dialogue>
  | { type: 'pong' }
  | BotAnswer
  | { type: 'bot_catalogo', nomes: NomesDoCatalogo | null }
  | { type: 'roll_requests', requests: AskedRoll[] }
  | { type: 'chat_message', sender: string, text: string, isWhisper?: boolean, target?: string }

type NewEntry = LogEntry extends infer Entry ? Entry extends LogEntry ? Omit<Entry, 'id' | 'time'> : never : never

const LOG_LIMIT = 100

export function useTable(session: PlayerSession) {
  const [table, change] = useReducer(changeTable, session, openTable)
  const [log, setLog] = useState<LogEntry[]>([])
  const [pings, setPings] = useState<Ping[]>([])
  const [handouts, setHandouts] = useState<Handout[]>([])
  const [handout, setHandout] = useState<Handout | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [dialogue, setDialogue] = useState<Dialogue | null>(null)
  const [diceThrow, setDiceThrow] = useState<Throw | null>(null)
  const [attackResult, setAttackResult] = useState<AttackResult | null>(null)
  const [restReport, setRestReport] = useState<RestReport | null>(null)
  const [catalog, setCatalog] = useState<NomesDoCatalogo | null>(null)
  const [askedRolls, setAskedRolls] = useState<AskedRoll[]>([])
  const [reward, setReward] = useState('')
  const askedCount = useRef(0)
  const [latency, setLatency] = useState<number | null>(null)
  const pingedAt = useRef(0)

  const write = useCallback((entry: NewEntry) => {
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    setLog(entries => [...entries, { ...entry, id: generateUUID(), time }].slice(-LOG_LIMIT))
  }, [])
  const report = useCallback((text: string) => write({ kind: 'event', text }), [write])

  const { ws, status, problem, retry, leave } = useConnection(session, snapshot => change({ type: 'resync', snapshot }))

  const send = useCallback((type: string, payload: object = {}) => {
    if (ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify({ type, ...payload }))
    return true
  }, [ws])

  const act = useCallback((action: PlayerActionInput) => {
    if (!send('player_action', { data: action })) report('Sem conexão com a mesa. Tente de novo quando ela voltar.')
  }, [send, report])

  const measureLatency = useCallback(() => {
    pingedAt.current = Date.now()
    send('ping', { timestamp: pingedAt.current })
  }, [send])

  const receive = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'game_state':
      case 'entity_update':
      case 'map_update':
      case 'map_patch':
        change(message)
        break
      case 'turn_change':
        change(message)
        report(`Rodada ${message.data.round}: vez de ${message.data.currentEntityName || 'alguém'}.`)
        playSound('turn_alert')
        break
      case 'quest_update':
        change(message)
        report('O Mestre atualizou as missões.')
        break
      case 'map_ping':
        setPings(current => [...current, { ...message.data, startTime: Date.now() }])
        break
      case 'action_result':
        for (const { text, roll } of message.data.lines) write(roll ? { kind: 'roll', roll } : { kind: 'event', text })
        if (message.data.rest) setRestReport(message.data.rest)
        break
      case 'attack_result':
        setAttackResult(message.data)
        report(message.data.summary)
        playSound(message.data.hit ? 'combat_hit' : 'combat_miss')
        break
      case 'error':
        setAttackResult(null)
        report(message.message)
        break
      case 'combat_event':
        if (message.data?.summary) report(message.data.summary)
        break
      case 'ambient_change':
        if (message.data?.theme) ambience.play(message.data.theme)
        if (message.data?.volume !== undefined) ambience.setVolume(message.data.volume)
        break
      case 'ambient_music_change':
        if (message.data?.mood) music.play(message.data.mood)
        break
      case 'dice_roll':
        setDiceThrow(message.data)
        break
      case 'handout_reveal':
        setHandout(message.data)
        setHandouts(known => [...known.filter(({ id }) => id !== message.data.id), message.data])
        report(`O Mestre revelou o documento **${message.data.title}**.`)
        playSound('turn_alert')
        break
      case 'scene_reveal':
        setScene(message.data)
        report(`O Mestre apresentou o cenário **${message.data.title}**.`)
        playSound('turn_alert')
        break
      case 'award_xp':
        setReward(`Você recebeu ${message.data.amount} de XP${message.data.reason ? ` (${message.data.reason})` : ''}.`)
        report(`Você recebeu **${message.data.amount} XP**${message.data.reason ? ` (${message.data.reason})` : ''}.`)
        playSound('turn_alert')
        break
      case 'sheet_reward': {
        const text = describeReward(message.data)
        setReward(text)
        report(text)
        playSound('turn_alert')
        break
      }
      case 'npc_dialogue': {
        const { speakerName, text } = message.data ?? message
        if (!speakerName || !text) break
        setDialogue(message.data ?? { ...message, speakerName, text })
        report(`**${speakerName}**: "${text}"`)
        playSound('notification')
        break
      }
      case 'pong':
        setLatency(Date.now() - pingedAt.current)
        break
      case 'bot_catalogo':
        setCatalog(message.nomes)
        break
      case 'roll_requests':
        if (message.requests.length > askedCount.current) playSound('turn_alert')
        askedCount.current = message.requests.length
        setAskedRolls(message.requests)
        break
      case 'bot_resposta':
        write({ kind: 'bot', answer: message })
        playSound('notification')
        break
      case 'chat_message': {
        const { sender, text, isWhisper, target } = message
        write({ kind: 'chat', sender, text, isWhisper, target })
      }
    }
  }, [report, write])

  useEffect(() => {
    const read = (text: string) => receive(readMessage<ServerMessage>(text, session.wsUrl))
    const listen = ({ data }: MessageEvent<string>) => read(data)
    releaseMessages(ws).forEach(read)
    ws.addEventListener('message', listen)
    return () => ws.removeEventListener('message', listen)
  }, [ws, receive, session.wsUrl])

  useEffect(() => {
    const timer = setInterval(measureLatency, 5000)
    return () => clearInterval(timer)
  }, [measureLatency])

  return {
    catalog, askedRolls, reward, setReward, table, status, problem, retry, latency, log, pings, handouts, handout, scene, dialogue, diceThrow, attackResult, restReport,
    send, act, report, leave, measureLatency, setPings, setHandout, setScene, setDialogue, setDiceThrow, setAttackResult, setRestReport,
    clearLog: () => setLog([]),
  }
}
