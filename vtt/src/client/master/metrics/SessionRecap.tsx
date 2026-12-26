import { useState } from 'react'
import Modal from '../../ui/Modal.tsx'
import { useLocalStorage } from '../../useLocalStorage.ts'
import { copyToClipboard } from '../../clipboard.ts'
import { buildRecap, describeStrongest, toRecapText } from './recap.ts'
import { readTableLog } from './tableLog.ts'
import styles from './SessionRecap.module.css'

interface SessionRecapProps {
  online: boolean
  onClose: () => void
  onSend: (text: string) => void
  isBotHere: boolean
  onPublish: (story: string) => boolean
}

export default function SessionRecap({ online, onClose, onSend, isBotHere, onPublish }: SessionRecapProps) {
  const [recap] = useState(() => buildRecap(readTableLog(), Date.now()))
  const [copied, setCopied] = useState(false)
  const [story, setStory] = useLocalStorage('vtp_session_story', '')
  const [publication, setPublication] = useState<'' | 'sent' | 'failed'>('')
  const empty = recap.attacks === 0 && recap.rolls === 0

  async function copy() {
    await copyToClipboard(toRecapText(recap))
    setCopied(true)
  }

  function send() {
    onSend(toRecapText(recap))
    onClose()
  }

  function publish() {
    setPublication(onPublish(story.trim()) ? 'sent' : 'failed')
  }

  return (
    <Modal isOpen onClose={onClose} title="Resumo da sessão">
      {empty ? (
        <p>Nada aconteceu na mesa hoje. Role dados ou resolva um ataque, e os números aparecem aqui.</p>
      ) : (
        <>
          <dl className={styles.numbers}>
            <div><dt>Dano causado</dt><dd>{recap.damage}</dd></div>
            <div><dt>Ataques</dt><dd>{recap.attacks}</dd></div>
            <div><dt>Rolagens de d20</dt><dd>{recap.rolls}</dd></div>
            <div><dt>Resultados 20 e 1</dt><dd>{recap.natural20} e {recap.natural1}</dd></div>
          </dl>
          {recap.strongest && <p>Golpe mais forte: {describeStrongest(recap.strongest)}.</p>}
          <div className={styles.actions}>
            <button type="button" className="btn btn-secondary" onClick={() => { void copy() }}>{copied ? 'Copiado' : 'Copiar'}</button>
            <button type="button" className="btn btn-primary" disabled={!online} title={online ? undefined : 'Ligue o servidor para enviar'} onClick={send}>Enviar na conversa</button>
          </div>
        </>
      )}
      <form className={styles.story} onSubmit={event => { event.preventDefault(); publish() }}>
        <label>
          <span className="input-label">O que aconteceu na história</span>
          <textarea className="input" rows={7} maxLength={4000} value={story} onChange={event => { setStory(event.target.value); setPublication('') }} placeholder="O grupo chegou à cidade, encontrou..." />
        </label>
        <p className="text-muted">Vai para o canal da mesa no Discord e para a memória do Oráculo, que passa a contar isso aos jogadores. Não escreva segredos. Publicar de novo na mesma sessão troca o texto anterior.</p>
        <button type="submit" className="btn btn-primary" disabled={!isBotHere || !story.trim()} title={isBotHere ? undefined : 'O bot do Discord não está na mesa'}>Publicar no Discord</button>
        {publication && <p role="status">{publication === 'sent' ? 'Enviado ao Discord.' : 'Não consegui enviar. O texto continua aqui.'}</p>}
      </form>
    </Modal>
  )
}
