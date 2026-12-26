import { useState, type FormEvent } from 'react'
import { MAX_TEXTO_DO_COMANDO, pedeMemoria, type ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import type { BotAnswer as Answer } from '../../protocol/discord.ts'
import BotAnswer from '../ui/BotAnswer.tsx'
import styles from './OraclePanel.module.css'

interface Props {
  isBotHere: boolean
  lastAnswer: Answer | null
  onAsk: (command: ComandoDoBot) => boolean
}

const MAX_QUESTION = MAX_TEXTO_DO_COMANDO

export default function OraclePanel({ isBotHere, lastAnswer, onAsk }: Props) {
  const [question, setQuestion] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [waiting, setWaiting] = useState<{ since: Answer | null } | null>(null)
  const isWaiting = isBotHere && waiting !== null && waiting.since === lastAnswer

  const ask = (event: FormEvent) => {
    event.preventDefault()
    const texto = question.trim()
    if (!texto || !onAsk({ comando: 'oraculo', texto, todos: isPublic && !pedeMemoria(texto) })) return
    setWaiting({ since: lastAnswer })
    setQuestion('')
  }

  if (!isBotHere) return <p className="text-muted">O Oráculo chega com o bot do Discord, e ele não está na mesa agora. O Mestre pode ver a ligação na aba Servidor.</p>

  return (
    <div className={styles.oracle}>
      <form onSubmit={ask}>
        <textarea className="input" rows={3} maxLength={MAX_QUESTION} value={question} onChange={event => setQuestion(event.target.value)} aria-label="Pergunta ao Oráculo" placeholder="Pergunte sobre regras, o mundo ou o seu herói" />
        <label><input type="checkbox" checked={isPublic} onChange={event => setIsPublic(event.target.checked)} /> Mostrar a resposta para a mesa</label>
        <button type="submit" className="btn btn-primary" disabled={!question.trim() || isWaiting}>{isWaiting ? 'O Oráculo está pensando' : 'Perguntar'}</button>
      </form>
      {lastAnswer && <div className={styles.answer} aria-live="polite"><BotAnswer answer={lastAnswer} /></div>}
    </div>
  )
}
