import { useCallback, useEffect, useState } from 'react'
import { AJUDA_DOS_COMANDOS_DO_BOT, type ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import type { BotAnswer } from '../../../protocol/discord.ts'
import { describeFreeRoll, rollFree } from '../../../rules/freeRoll.ts'
import { parseWhisper } from '../../player/chat.ts'
import { askBot, parseActionCommand, parseBotCommand } from '../../player/commands.ts'
import { playSound } from '../../sound/effects.ts'
import { recordDice } from '../metrics/tableLog.ts'
import { addMessage, fromBot, fromChat, fromMaster, fromRoll, MASTER, readMessages, saveMessages, type ChatMessage } from './messages.ts'

interface Options {
  sessionCode: string
  isOnline: boolean
  names: string[]
  broadcast: (type: string, data: object) => unknown
  sendCommand: (command: ComandoDoBot) => boolean
}

const HELP = [
  '**Comandos da conversa**',
  '**/r 1d20+3 [Percepção]** rola dados, de 1 a 10 por vez, só d20 e d4.',
  '**/gmroll 1d20+3** rola em segredo, só para você.',
  '**/w Aurelio Venha comigo** manda um sussurro.',
  AJUDA_DOS_COMANDOS_DO_BOT,
].join('\n')

export function useMasterChat({ sessionCode, isOnline, names, broadcast, sendCommand }: Options) {
  const [messages, setMessages] = useState(readMessages)
  const add = useCallback((message: ChatMessage | null) => {
    if (message) setMessages(current => addMessage(current, message))
  }, [])

  useEffect(() => saveMessages(messages), [messages])

  useEffect(() => {
    const onChat = (event: Event) => add(fromChat((event as CustomEvent).detail ?? {}))
    const onRoll = (event: Event) => add(fromRoll((event as CustomEvent).detail ?? {}))
    const onAnswer = (event: Event) => add(fromBot((event as CustomEvent<BotAnswer>).detail))
    window.addEventListener('vtp:bot_resposta', onAnswer)
    window.addEventListener('vtp:chat_message', onChat)
    window.addEventListener('vtp:dice_roll', onRoll)
    return () => {
      window.removeEventListener('vtp:bot_resposta', onAnswer)
      window.removeEventListener('vtp:chat_message', onChat)
      window.removeEventListener('vtp:dice_roll', onRoll)
    }
  }, [add])

  const send = (text: string, target: string | null) => {
    if (!isOnline) return
    broadcast('chat_message', { sender: MASTER, text, timestamp: new Date().toISOString(), ...(target ? { target, isWhisper: true } : {}) })
  }

  const say = (text: string, target: string | null = null) => {
    add(fromMaster(text, 'chat', target))
    send(text, target)
  }

  const run = (text: string, target: string | null = null): boolean => {
    const whisper = parseWhisper(text, names)
    if (whisper) {
      say(whisper.text, whisper.target)
      return true
    }
    const action = parseActionCommand(text)
    if (action?.kind === 'roll') {
      const roll = rollFree(action)
      const line = describeFreeRoll(MASTER, roll, action.label)
      playSound('dice_roll')
      recordDice(sessionCode, { author: MASTER, diceType: `d${action.sides}`, raw: roll.kept, modifier: action.modifier })
      add(fromMaster(action.secret ? `Só você vê. ${line}` : line, 'roll', target))
      if (!action.secret) send(line, target)
      return true
    }
    const command = parseBotCommand(text)
    if (command) {
      const note = askBot(command, sendCommand)
      if (note) add(fromMaster(note))
      return true
    }
    if (text.startsWith('/')) {
      const isHelp = /^\/(help|ajuda)\b/i.test(text)
      add(fromMaster(isHelp ? HELP : 'Não entendi esse comando. Escreva **/help** para ver os que existem.'))
      return isHelp
    }
    say(text, target)
    return true
  }

  return { messages, run, clear: () => setMessages([]) }
}
