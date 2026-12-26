import qrcode from 'qrcode-generator'
import { useMemo, useState } from 'react'
import type { InternetStatus } from '../../../protocol/internet.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import { copyToClipboard } from '../../clipboard.ts'
import styles from './ServerPage.module.css'
import { useServer } from './useServer.ts'

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1)$/
const LOCAL_ADDRESS = /localhost|127\.0\.0\.1/
const PRIVATE_HOSTS = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/
const COPIED_MS = 2000
const INTERNET_TEXT: Record<InternetStatus['state'], string> = {
  closed: 'Cria um link temporário da Cloudflare, e ninguém precisa instalar nada. Na primeira vez, este computador baixa um programa de até 56 MB.',
  opening: 'Criando o link. Na primeira vez pode levar alguns minutos.',
  open: 'A mesa está aberta para a internet. O link vale até você fechar aqui ou desligar o servidor.',
  failed: 'Não consegui abrir a mesa para a internet.',
}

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

function InternetAccess() {
  const { internet: { state, message }, openInternet, closeInternet } = useServer()

  return (
    <div className={styles.internet}>
      <h3>Jogar com quem está longe</h3>
      <p role="status">{message ?? INTERNET_TEXT[state]}</p>
      <div className={styles.buttons}>
        {state === 'open' || state === 'opening'
          ? <button type="button" className="btn btn-secondary" onClick={closeInternet}>{state === 'open' ? 'Fechar para a internet' : 'Cancelar'}</button>
          : <button type="button" className="btn btn-primary" onClick={openInternet}>Abrir para a internet</button>}
      </div>
    </div>
  )
}

export default function Invitation() {
  const { sessionCode, addresses, url, renewCode, internet } = useServer()
  const isLocal = LOCAL_HOSTS.test(window.location.hostname)
  const [address, setAddress] = useState('')
  const host = isLocal ? address || addresses[0] || window.location.hostname : window.location.hostname

  const publicAddress = isLocal ? internet.address : undefined

  const link = useMemo(() => {
    if (publicAddress) return `${new URL('player.html', publicAddress).href}?${new URLSearchParams({ code: sessionCode }).toString()}`
    const page = new URL('player.html', window.location.href.split('#')[0])
    if (isLocal) page.hostname = host
    page.search = new URLSearchParams({ code: sessionCode, server: url.replace(LOCAL_ADDRESS, host) }).toString()
    return page.href
  }, [host, isLocal, publicAddress, url, sessionCode])

  const code = useMemo(() => {
    const picture = qrcode(0, 'M')
    picture.addData(link)
    picture.make()
    return picture.createSvgTag({ scalable: true, margin: 4 })
  }, [link])

  return (
    <section className={styles.invitation}>
      <div className={styles.qr} role="img" aria-label="QR code para entrar na mesa" dangerouslySetInnerHTML={{ __html: code }} />
      <div>
        <h2>Código da mesa</h2>
        <p className={styles.code}>{sessionCode || 'Aguarde'}</p>
        <p>{!publicAddress && (isLocal || PRIVATE_HOSTS.test(host)) ? 'Quem joga aponta a câmera para o QR code, no mesmo Wi-Fi que este computador.' : 'Quem joga entra com o QR code ou com o link, de qualquer lugar.'}</p>
        <div className={styles.buttons}>
          <CopyButton text={link} label="Copiar link" />
          <CopyButton text={sessionCode} label="Copiar código" />
          <button type="button" className="btn btn-ghost" onClick={renewCode}>Trocar código</button>
        </div>
        {isLocal && !publicAddress && addresses.length > 1 && (
          <label className={styles.address}>
            <span className="input-label">Se o QR code não abrir no celular, tente outro endereço</span>
            <select className="input select" value={host} onChange={event => setAddress(event.target.value)}>
              {addresses.map(ip => <option key={ip} value={ip}>{ip}</option>)}
            </select>
          </label>
        )}
        {isLocal && <InternetAccess />}
      </div>
    </section>
  )
}
