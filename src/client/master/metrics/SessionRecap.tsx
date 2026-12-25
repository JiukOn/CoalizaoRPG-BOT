import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { copyToClipboard } from '@shared/utils/clipboard.js'
import { buildRecap, describeStrongest, toRecapText } from './recap.ts'
import { readTableLog } from './tableLog.ts'
import styles from './SessionRecap.module.css'

interface SessionRecapProps {
  online: boolean
  onClose: () => void
  onSend: (text: string) => void
}

export default function SessionRecap({ online, onClose, onSend }: SessionRecapProps) {
  const [recap] = useState(() => buildRecap(readTableLog(), Date.now()))
  const [copied, setCopied] = useState(false)
  const empty = recap.attacks === 0 && recap.rolls === 0

  async function copy() {
    await copyToClipboard(toRecapText(recap))
    setCopied(true)
  }

  function send() {
    onSend(toRecapText(recap))
    onClose()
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
    </Modal>
  )
}
