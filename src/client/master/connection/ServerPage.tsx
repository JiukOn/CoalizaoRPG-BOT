import { useMemo, useState } from 'react'
import { useServer } from '@master/context/ServerContext.jsx'
import { WS_STATUS } from '@shared/hooks/useWebSocket.js'
import { Glyph } from '@shared/icons/index.jsx'
import { copyToClipboard } from '@shared/utils/clipboard.js'
import { generateQRCodeSvg } from '@shared/utils/qrCodeGenerator.js'
import { Section } from '../catalog/Sheet.tsx'
import sheet from '../catalog/Sheet.module.css'
import ServerCopies from './ServerCopies.tsx'
import styles from './ServerPage.module.css'

interface Player {
  id: string
  name: string
}

interface Server {
  status: string
  sessionCode: string
  players: Player[]
  serverIps: string[]
  wsUrl: string | null
  serverPort: number
  setServerPort: (port: number) => void
  connect: (port: number) => void
  relayMode: boolean
  setRelayMode: (relay: boolean) => void
  relayUrl: string
  setRelayUrl: (url: string) => void
  connectViaRelay: (url: string) => void
  disconnect: () => void
  requestNewCode: () => void
  authError: string
  submitMasterPassword: (password: string) => void
}

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1)$/
const COPIED_MS = 2000

const STATUS_TEXT: Record<string, string> = {
  [WS_STATUS.CONNECTED]: 'Mesa aberta',
  [WS_STATUS.CONNECTING]: 'Conectando',
  [WS_STATUS.ERROR]: 'Não conectou',
  [WS_STATUS.DISCONNECTED]: 'Mesa fechada',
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

function Invitation({ server }: { server: Server }) {
  const isLocal = LOCAL_HOSTS.test(window.location.hostname)
  const [address, setAddress] = useState('')
  const host = isLocal && !server.relayMode ? address || server.serverIps[0] || window.location.hostname : window.location.hostname

  const link = useMemo(() => {
    const page = new URL('player.html', window.location.href.split('#')[0])
    if (isLocal) page.hostname = host
    const target = server.relayMode ? server.relayUrl : (server.wsUrl ?? '').replace(/localhost|127\.0\.0\.1/, host)
    page.search = new URLSearchParams({ code: server.sessionCode, server: target }).toString()
    return page.href
  }, [host, isLocal, server.relayMode, server.relayUrl, server.wsUrl, server.sessionCode])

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
        <p className={styles.code}>{server.sessionCode || 'Aguarde'}</p>
        <p>{server.relayMode ? 'Quem joga entra pela internet com o QR code ou com o link.' : 'Quem joga aponta a câmera para o QR code, no mesmo Wi-Fi que este computador.'}</p>
        <div className={styles.buttons}>
          <CopyButton text={link} label="Copiar link" />
          <CopyButton text={server.sessionCode} label="Copiar código" />
          <button type="button" className="btn btn-ghost" onClick={server.requestNewCode}>Trocar código</button>
        </div>
        {isLocal && !server.relayMode && server.serverIps.length > 1 && (
          <label className={styles.address}>
            <span className="input-label">Se o QR code não abrir no celular, tente outro endereço</span>
            <select className="input select" value={host} onChange={event => setAddress(event.target.value)}>
              {server.serverIps.map(ip => <option key={ip} value={ip}>{ip}</option>)}
            </select>
          </label>
        )}
      </div>
    </section>
  )
}

function ConnectionForm({ server, online }: { server: Server, online: boolean }) {
  const [port, setPort] = useState(String(server.serverPort))
  const [relay, setRelay] = useState(server.relayUrl)
  const [password, setPassword] = useState('')

  function connect() {
    if (server.relayMode) {
      server.setRelayUrl(relay.trim())
      server.connectViaRelay(relay.trim())
      return
    }
    const number = Number(port) || 3001
    server.setServerPort(number)
    server.connect(number)
  }

  function chooseMode(relayMode: boolean) {
    if (relayMode === server.relayMode) return
    server.disconnect()
    server.setRelayMode(relayMode)
  }

  return (
    <div className={styles.connection}>
      <fieldset className={styles.modes}>
        <legend className="input-label">Onde a mesa acontece</legend>
        <label>
          <input type="radio" name="modo" checked={!server.relayMode} onChange={() => chooseMode(false)} />
          <span><strong>Na mesma rede</strong>Todo mundo no mesmo Wi-Fi ou em uma VPN.</span>
        </label>
        <label>
          <input type="radio" name="modo" checked={server.relayMode} onChange={() => chooseMode(true)} />
          <span><strong>Pela internet</strong>Usa um servidor intermediário, para até 8 jogadores.</span>
        </label>
      </fieldset>
      {server.relayMode ? (
        <label>
          <span className="input-label">Endereço do servidor intermediário</span>
          <input className="input" type="url" placeholder="wss://minha-mesa.exemplo.com" value={relay} disabled={online} onChange={event => setRelay(event.target.value)} />
        </label>
      ) : (
        <label className={styles.port}>
          <span className="input-label">Porta</span>
          <input className="input" type="number" min={1024} max={65535} value={port} disabled={online} onChange={event => setPort(event.target.value)} />
        </label>
      )}
      <div className={styles.buttons}>
        {online ? (
          <button type="button" className="btn btn-secondary" onClick={server.disconnect}>Fechar a mesa</button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={server.status === WS_STATUS.CONNECTING || (server.relayMode && !relay.trim())}
            onClick={connect}
          >
            {server.status === WS_STATUS.CONNECTING ? 'Conectando' : 'Abrir a mesa'}
          </button>
        )}
      </div>
      {server.authError && (
        <form className={styles.password} onSubmit={event => { event.preventDefault(); server.submitMasterPassword(password) }}>
          <label>
            <span className="input-label">Senha do Mestre</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!password}>Entrar</button>
          <p role="alert">{server.authError}</p>
        </form>
      )}
    </div>
  )
}

export default function ServerPage() {
  const server = useServer() as unknown as Server
  const online = server.status === WS_STATUS.CONNECTED

  return (
    <div className={styles.page}>
      <p className={styles.status} data-online={online} role="status"><Glyph name={online ? 'rede' : 'semRede'} size={18} /> {STATUS_TEXT[server.status] ?? 'Mesa fechada'}</p>
      {online ? <Invitation server={server} /> : <ConnectionForm server={server} online={false} />}
      {online && (
        <section>
          <h2>{server.players.length === 0 ? 'Ninguém entrou ainda' : 'Quem está na mesa'}</h2>
          {server.players.length > 0 && (
            <ul className={styles.players}>{server.players.map(player => <li key={player.id}>{player.name || 'Sem nome'}</li>)}</ul>
          )}
        </section>
      )}
      <div>
        {online && <Section title="Conexão"><ConnectionForm server={server} online /></Section>}
        <Section title="Precisa de ajuda para conectar?" open={!online}>
          <ul className={styles.help}>
            {server.relayMode ? (
              <>
                <li>Publique a pasta server/relay em um serviço de hospedagem e cole aqui o endereço que ele der, começando com wss://.</li>
                <li>O servidor intermediário só repassa as mensagens. A campanha continua no seu computador.</li>
              </>
            ) : (
              <>
                <li>A mesa precisa do servidor ligado. Na pasta do projeto, rode <code>npm run server</code>.</li>
                <li>Para jogar com alguém de fora da sua rede, use Hamachi, ZeroTier ou Tailscale.</li>
                <li>O código muda quando o servidor é reiniciado.</li>
              </>
            )}
          </ul>
        </Section>
        <Section title="Cópias dos arquivos do servidor"><ServerCopies /></Section>
      </div>
      <p className={sheet.lead} hidden={online}>Sem a mesa aberta você ainda pode preparar tudo: só os jogadores ficam de fora.</p>
    </div>
  )
}
