import { useState, type FormEvent } from 'react'
import ChatInput from '../chat/ChatInput.tsx'
import type { ChatContext } from '../chat/suggestions.ts'
import type { ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import BotAnswer from '../ui/BotAnswer.tsx'
import RichText from '../ui/RichText.tsx'
import RollResult from '../ui/RollResult.tsx'
import { fillAttributes } from '../shortcuts.ts'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { playSound } from '../sound/effects.ts'
import styles from './Chat.module.css'
import { parseWhisper, type LogEntry } from './chat.ts'
import { COMMAND_HELP, parseActionCommand, parseBotCommand } from './commands.ts'
import Macros from './Macros.tsx'
import type { TableEntity } from './session.ts'

interface Props {
  log: LogEntry[]
  entity: TableEntity | null
  playerName: string
  names: string[]
  catalog: ChatContext['catalog']
  onAction: (action: PlayerActionInput) => void
  onSay: (text: string, target?: string) => void
  onAsk: (command: ComandoDoBot) => void
  onNote: (text: string) => void
  onClear: () => void
  onMeasure: () => void
  onDamage: (targetId: string | number | undefined, amount: number, targetName?: string) => void
}

function signature({ sender, target, isWhisper }: Extract<LogEntry, { kind: 'chat' }>, playerName: string) {
  if (!isWhisper) return sender
  return sender === playerName ? `Sussurro para ${target}` : `Sussurro de ${sender}`
}

export default function Chat({ log, entity, playerName, names, catalog, onAction, onSay, onAsk, onNote, onClear, onMeasure, onDamage }: Props) {
  const [draft, setDraft] = useState('')

  const run = (text: string): boolean => {
    const whisper = parseWhisper(text, names)
    if (whisper) {
      onSay(whisper.text, whisper.target)
      return true
    }
    const action = parseActionCommand(text)
    if (action) {
      playSound('dice_roll')
      onAction(action)
      return true
    }
    const command = parseBotCommand(text)
    if (command) {
      onAsk(command)
      return true
    }
    if (!text.startsWith('/')) {
      onSay(text)
      return true
    }
    switch (text.slice(1).split(/\s/, 1)[0]?.toLowerCase()) {
      case 'help':
      case 'ajuda':
        onNote(COMMAND_HELP)
        return true
      case 'clear':
      case 'limpar':
        onClear()
        return true
      case 'ping':
        onMeasure()
        onNote('Medindo a conexão com o servidor.')
        return true
      default:
        onNote('Não entendi esse comando. Escreva **/help** para ver os que existem.')
        return false
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = fillAttributes(draft.trim(), entity ?? {})
    if (text && run(text)) setDraft('')
  }

  return (
    <div className={styles.chat}>
      <div className={styles.log}>
        {log.length === 0 && <p className="text-muted">A conversa e as rolagens da mesa aparecem aqui.</p>}
        <ol>
          {log.map(entry => (
            <li key={entry.id}>
              {entry.kind === 'roll' && <RollResult roll={entry.roll} time={entry.time} onDamage={onDamage} />}
              {entry.kind === 'event' && <div className={styles.entry}><time>{entry.time}</time><p><RichText text={entry.text} /></p></div>}
              {entry.kind === 'bot' && <div className={`${styles.entry} ${entry.answer.todos ? '' : styles.whisper}`}><time>{entry.time}</time><p><BotAnswer answer={entry.answer} /></p></div>}
              {entry.kind === 'chat' && (
                <div className={`${styles.entry} ${entry.isWhisper ? styles.whisper : ''}`}>
                  <time>{entry.time}</time>
                  <p><strong>{signature(entry, playerName)}:</strong> {entry.text}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      <Macros onPick={setDraft} />
      <form className={styles.form} onSubmit={submit}>
        <ChatInput value={draft} onChange={setDraft} context={{ isMaster: false, names, catalog, tabs: [] }} placeholder="Escreva, ou / para comandos" />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>Enviar</button>
      </form>
    </div>
  )
}
