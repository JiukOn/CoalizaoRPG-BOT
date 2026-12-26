import { useMemo, useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { copyToClipboard } from '@shared/utils/clipboard.js'
import { generateQRCodeSvg } from '@shared/utils/qrCodeGenerator.js'
import styles from './ServerPage.module.css'
import { useServer } from './useServer.ts'

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1)$/
const LOCAL_ADDRESS = /localhost|127\.0\.0\.1/
const PRIVATE_HOSTS = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/
const COPIED_MS = 2000

function CopyButton({ text, label }: { text: string, label: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    if (!await copyToClipboard(text)) return
    setCopied(true)
    setTimeout(() => setCopied(false), COPIED_MS)
  }

  return (
    <button type="button" className="btn btn-secondary" onClick={() => { void copy() }}>
      <Glyph name={copied ? 'certo' : 'copiar'} size={16} /> {copied ? 'Copiado' : label}
    </button>
  )
}

export default function Invitation() {
  const { sessionCode, addresses, url, renewCode } = useServer()
  const isLocal = LOCAL_HOSTS.test(window.location.hostname)
  const [address, setAddress] = useState('')
  const host = isLocal ? address || addresses[0] || window.location.hostname : window.location.hostname

  const link = useMemo(() => {
    const page = new URL('player.html', window.location.href.split('#')[0])
    if (isLocal) page.hostname = host
    page.search = new URLSearchParams({ code: sessionCode, server: url.replace(LOCAL_ADDRESS, host) }).toString()
    return page.href
  }, [host, isLocal, url, sessionCode])

  const code = useMemo(() => {
    try {
      return generateQRCodeSvg(link, 220) as string
    } catch {
      return ''
    }
  }, [link])

  return (
    <section className={styles.invitation}>
      {code && <div className={styles.qr} role="img" aria-label="QR code para entrar na mesa" dangerouslySetInnerHTML={{ __html: code }} />}
      <div>
        <h2>Código da mesa</h2>
        <p className={styles.code}>{sessionCode || 'Aguarde'}</p>
        <p>{isLocal || PRIVATE_HOSTS.test(host) ? 'Quem joga aponta a câmera para o QR code, no mesmo Wi-Fi que este computador.' : 'Quem joga entra com o QR code ou com o link, de qualquer lugar.'}</p>
        <div className={styles.buttons}>
          <CopyButton text={link} label="Copiar link" />
          <CopyButton text={sessionCode} label="Copiar código" />
          <button type="button" className="btn btn-ghost" onClick={renewCode}>Trocar código</button>
        </div>
        {isLocal && addresses.length > 1 && (
          <label className={styles.address}>
            <span className="input-label">Se o QR code não abrir no celular, tente outro endereço</span>
            <select className="input select" value={host} onChange={event => setAddress(event.target.value)}>
              {addresses.map(ip => <option key={ip} value={ip}>{ip}</option>)}
            </select>
          </label>
        )}
      </div>
    </section>
  )
}
