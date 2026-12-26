import { useState, type FormEvent } from 'react'
import QuickMacrosBar from '@player/components/hud/QuickMacrosBar.jsx'
import RichText from '@shared/components/RichText.jsx'
import RollCard from '@shared/components/RollCard.jsx'
import { resolveMacroCommand } from '@shared/utils/actionHotbar.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { playSound } from '../sound.ts'
import styles from './Chat.module.css'
import { parseWhisper, type LogEntry } from './chat.ts'
import { COMMAND_HELP, parseActionCommand } from './commands.ts'
import type { TableEntity } from './session.ts'

interface Props {
  log: LogEntry[]
  entity: TableEntity | null
  playerName: string
  names: string[]
  onAction: (action: PlayerActionInput) => void
  onSay: (text: string, target?: string) => void
  onNote: (text: string) => void
  onClear: () => void
  onMeasure: () => void
  onDamage: (targetId: string | number | undefined, amount: number, targetName?: string) => void
}

function signature({ sender, target, isWhisper }: Extract<LogEntry, { kind: 'chat' }>, playerName: string) {
  if (!isWhisper) return sender
  return sender === playerName ? `Sussurro para ${target}` : `Sussurro de ${sender}`
}

export default function Chat({ log, entity, playerName, names, onAction, onSay, onNote, onClear, onMeasure, onDamage }: Props) {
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
    const text = resolveMacroCommand(draft.trim(), entity ?? {})
    if (text && run(text)) setDraft('')
  }

  return (
    <div className={styles.chat}>
      <div className={styles.log}>
        {log.length === 0 && <p className="text-muted">A conversa e as rolagens da mesa aparecem aqui.</p>}
        <ol>
          {log.map(entry => (
            <li key={entry.id}>
              {entry.kind === 'roll' && <RollCard {...entry.roll} time={entry.time} onApplyDamage={onDamage} />}
              {entry.kind === 'event' && <div className={styles.entry}><time>{entry.time}</time><p><RichText text={entry.text} /></p></div>}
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
      <QuickMacrosBar onExecuteCommand={setDraft} />
      <form className={styles.form} onSubmit={submit}>
        <input className="input" value={draft} onChange={event => setDraft(event.target.value)} aria-label="Mensagem" placeholder="Escreva ou role com /r 1d20" />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>Enviar</button>
      </form>
    </div>
  )
}
