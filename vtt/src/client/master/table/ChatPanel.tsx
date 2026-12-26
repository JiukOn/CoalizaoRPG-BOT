import { useState, type FormEvent } from 'react'
import ChatInput from '../../chat/ChatInput.tsx'
import type { ChatContext } from '../../chat/suggestions.ts'
import BotAnswer from '../../ui/BotAnswer.tsx'
import RichText from '../../ui/RichText.tsx'
import { Glyph } from '../../ui/Glyph.tsx'
import chat from '../../player/Chat.module.css'
import type { ChatMessage } from './messages.ts'
import styles from './Table.module.css'

interface Props {
  messages: ChatMessage[]
  names: string[]
  catalog: ChatContext['catalog']
  tabs: string[]
  onSubmit: (text: string, target: string | null) => boolean
  onClear: () => void
}

export default function ChatPanel({ messages, names, catalog, tabs, onSubmit, onClear }: Props) {
  const [draft, setDraft] = useState('')
  const [chosen, setChosen] = useState('')
  const target = names.includes(chosen) ? chosen : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (text && onSubmit(text, target)) setDraft('')
  }

  return (
    <div className={chat.chat}>
      <div className={chat.form}>
        <select className="input select" aria-label="Para quem" value={target ?? ''} onChange={event => setChosen(event.target.value)}>
          <option value="">Para todos</option>
          {names.map(name => <option key={name} value={name}>Sussurrar para {name}</option>)}
        </select>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClear} title="Limpar mensagens" aria-label="Limpar mensagens"><Glyph name="lixeira" size={18} /></button>
      </div>
      <div className={chat.log}>
        {messages.length === 0 && <p className="text-muted">Ninguém falou nada ainda. Escreva abaixo ou role com /r 1d20+2.</p>}
        <ol>
          {messages.map(({ id, time, sender, text, type, target: to, isWhisper, answer }) => (
            <li key={id} className={`${chat.entry} ${isWhisper ? chat.whisper : ''} ${type === 'roll' ? styles.roll : ''}`}>
              <time>{time}</time>
              {answer
                ? <p><BotAnswer answer={answer} /></p>
                : <p><strong>{sender}{to ? ` para ${to}` : ''}:</strong> <RichText text={text} /></p>}
            </li>
          ))}
        </ol>
      </div>
      <form className={chat.form} onSubmit={submit}>
        <ChatInput value={draft} onChange={setDraft} context={{ isMaster: true, names, catalog, tabs }} placeholder={target ? `Sussurrar para ${target}` : 'Escreva, ou / para comandos'} />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>Enviar</button>
      </form>
    </div>
  )
}
