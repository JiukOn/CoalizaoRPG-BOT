import { useState } from 'react'
import type { DiscordStatus } from '../../../protocol/discord.ts'
import type { InternetStatus } from '../../../protocol/internet.ts'
import styles from './ServerPage.module.css'
import { useServer } from './useServer.ts'

function describeLink({ isBotHere }: DiscordStatus, { state }: InternetStatus): string {
  if (isBotHere) return 'O bot está na mesa. As rolagens públicas aparecem no Discord, e os jogadores entram com /mesa entrar ou com o usuário e a senha da ficha.'
  if (state === 'open') return 'O endereço da mesa já foi enviado. O bot costuma chegar em menos de um minuto, se estiver ligado.'
  return 'O bot chega sozinho quando a mesa estiver aberta para a internet.'
}

function PairForm() {
  const { discord: { problem }, pairDiscord } = useServer()
  const [code, setCode] = useState('')

  return (
    <>
      <p>Os jogadores só entram com a mesa ligada ao Discord, porque o usuário e a senha são os mesmos de lá. Use <strong>/mesa conectar</strong> e cole aqui o código que o bot mostrar. É uma vez só, e a mesa abre para a internet em seguida.</p>
      <form className={styles.password} onSubmit={event => { event.preventDefault(); pairDiscord(code) }}>
        <label>
          <span className="input-label">Código do Discord</span>
          <input className="input" type="password" autoComplete="off" value={code} onChange={event => setCode(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!code.trim()}>Ligar ao Discord</button>
        <p role="alert">{problem}</p>
      </form>
    </>
  )
}

export default function DiscordLink() {
  const { discord, internet, unpairDiscord, setDiscordOpensInternet } = useServer()

  return (
    <section>
      <h2>Discord</h2>
      {!discord.isPaired ? <PairForm /> : (
        <>
          <p>Ligada como <strong>{discord.name}</strong>.</p>
          <p role="status">{discord.problem ?? describeLink(discord, internet)}</p>
          {discord.copiedAt && <p>Última cópia da campanha na nuvem: {new Date(discord.copiedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. Para recuperar, use <strong>/mesa copias</strong> no Discord.</p>}
          <label className={styles.option}>
            <input type="checkbox" checked={discord.opensInternet} onChange={event => setDiscordOpensInternet(event.target.checked)} />
            Abrir para a internet sozinha quando eu ligar o VTT
          </label>
          <div className={styles.buttons}>
            <button type="button" className="btn btn-secondary" onClick={unpairDiscord}>Desligar do Discord</button>
          </div>
        </>
      )}
    </section>
  )
}
