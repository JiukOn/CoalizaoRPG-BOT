import { useState } from 'react'
import { Glyph } from '../../ui/Glyph.tsx'
import { Section } from '../catalog/Sheet.tsx'
import sheet from '../catalog/Sheet.module.css'
import DiscordLink from './DiscordLink.tsx'
import Invitation from './Invitation.tsx'
import ServerCopies from './ServerCopies.tsx'
import SheetLinks from './SheetLinks.tsx'
import styles from './ServerPage.module.css'
import { useServer, type ServerStatus } from './useServer.ts'

const STATUS_TEXT: Record<ServerStatus, string> = {
  online: 'Mesa aberta',
  connecting: 'Conectando',
  failed: 'Não encontrei o servidor. Vou tentar de novo sozinho.',
  refused: 'Falta a senha do Mestre',
  closed: 'Mesa fechada',
}

export function PasswordForm() {
  const { refusal, enter } = useServer()
  const [password, setPassword] = useState('')

  return (
    <form className={styles.password} onSubmit={event => { event.preventDefault(); enter(password) }}>
      <label>
        <span className="input-label">Senha do Mestre</span>
        <input className="input" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!password}>Entrar</button>
      <p role="alert">{refusal}</p>
    </form>
  )
}

function ConnectionForm() {
  const { status, isOnline, open, close } = useServer()

  return (
    <div className={styles.connection}>
      <div className={styles.buttons}>
        {isOnline
          ? <button type="button" className="btn btn-secondary" onClick={close}>Fechar a mesa</button>
          : <button type="button" className="btn btn-primary" disabled={status === 'connecting'} onClick={open}>{status === 'connecting' ? 'Conectando' : 'Abrir a mesa'}</button>}
      </div>
      {status === 'refused' && <PasswordForm />}
    </div>
  )
}

export default function ServerPage() {
  const { status, isOnline, players } = useServer()

  return (
    <div className={styles.page}>
      <p className={styles.status} data-online={isOnline} role="status"><Glyph name={isOnline ? 'rede' : 'semRede'} size={18} /> {STATUS_TEXT[status]}</p>
      {isOnline ? <Invitation /> : <ConnectionForm />}
      {isOnline && (
        <section>
          <h2>{players.length === 0 ? 'Ninguém entrou ainda' : 'Quem está na mesa'}</h2>
          {players.length > 0 && <ul className={styles.players}>{players.map(({ id, name }) => <li key={id}>{name || 'Sem nome'}</li>)}</ul>}
        </section>
      )}
      {isOnline && <DiscordLink />}
      {isOnline && <SheetLinks />}
      <div>
        {isOnline && <Section title="Conexão"><ConnectionForm /></Section>}
        <Section title="Precisa de ajuda para conectar?" open={!isOnline}>
          <ul className={styles.help}>
            <li>A mesa precisa do servidor ligado. Na pasta do projeto, rode <code>npm start</code>.</li>
            <li>Para jogar com alguém de fora da sua rede, clique em Abrir para a internet e mande o link novo. Se ele não funcionar, use Tailscale, ZeroTier ou Hamachi.</li>
            <li>Também dá para hospedar o VTT na internet, com senha de Mestre. O README explica como.</li>
          </ul>
        </Section>
        <Section title="Cópias dos arquivos do servidor"><ServerCopies /></Section>
      </div>
      <p className={sheet.lead} hidden={isOnline}>Sem a mesa aberta você ainda pode preparar tudo: só os jogadores ficam de fora.</p>
    </div>
  )
}
