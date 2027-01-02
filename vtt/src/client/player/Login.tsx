import { useEffect, useState, type FormEvent } from 'react'
import { Glyph } from '../ui/Glyph.tsx'
import { findServer } from '../serverAddress.ts'
import { cleanCode, CODE_LENGTH, forgetEntry, getTableUrl, joinTable, readEntry, readInvite, readUsername, type TableAddress } from './login.ts'
import type { PlayerSession } from './session.ts'

interface Props {
  entersAlone: boolean
  onConnect: (session: PlayerSession) => void
}

const PLACES: [boolean, string][] = [[false, 'Mesma rede'], [true, 'Pela internet']]
const TEXT_LIMIT = 100

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.')

export default function Login({ entersAlone, onConnect }: Props) {
  const [page] = useState(() => findServer(window.location))
  const [invite] = useState(() => readInvite(window.location))
  const [entry] = useState(() => (entersAlone ? readEntry(invite) : null))
  const ticket = entersAlone && invite.code.length === CODE_LENGTH ? invite.ticket : ''
  const [code, setCode] = useState(invite.code || entry?.code || '')
  const [address, setAddress] = useState<TableAddress>({ host: page.host, port: page.port, isOnline: Boolean(invite.server), online: invite.server })
  const [username, setUsername] = useState(readUsername)
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(Boolean(entry || ticket))
  const [error, setError] = useState('')
  const [showsAddress, setShowsAddress] = useState(!invite.code)

  const fail = (reason: unknown) => {
    setError(messageOf(reason))
    setShowsAddress(true)
    setIsBusy(false)
  }

  useEffect(() => {
    if (!entry && !ticket) return
    let isCurrent = true
    const enter = entry
      ? () => joinTable(entry.url, entry.code, { pass: entry.pass }, entry.ticket)
      : async () => joinTable(getTableUrl(address, page), invite.code, { ticket }, ticket)
    enter()
      .then(session => {
        if (isCurrent) onConnect(session)
        else session.ws.close()
      })
      .catch(reason => {
        if (!isCurrent) return
        forgetEntry()
        fail(reason)
      })
    return () => { isCurrent = false }
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (code.length !== CODE_LENGTH) {
      setError(`O código da mesa tem ${CODE_LENGTH} letras e números.`)
      return
    }
    setError('')
    setIsBusy(true)
    try {
      onConnect(await joinTable(getTableUrl(address, page), code, { username: username.trim(), password }))
    } catch (reason) {
      fail(reason)
    }
  }

  return (
    <main className="gate">
      <div className="gate-inner narrow">
        <header className="gate-title">
          <Glyph name="d20" size={64} color="var(--enemy)" />
          <div>
            <h1>Coalizão</h1>
            <p>A mesa está posta. Só falta você.</p>
          </div>
        </header>
        <form className="plate gate-card" onSubmit={submit}>
          <label>
            <span className="input-label">Código da mesa</span>
            <input
              className="input gate-code"
              value={code}
              onChange={event => setCode(cleanCode(event.target.value))}
              placeholder="GH4K9X"
              maxLength={CODE_LENGTH}
              autoCapitalize="characters"
              autoComplete="off"
            />
            {invite.code && <span className="text-muted">Veio pelo convite do Mestre.</span>}
          </label>
          {showsAddress && <AddressFields address={address} onChange={changes => { setAddress(current => ({ ...current, ...changes })); setError('') }} />}
          <label>
            <span className="input-label">Usuário</span>
            <input className="input" name="username" value={username} onChange={event => setUsername(event.target.value)} placeholder="Nome da sua ficha" maxLength={TEXT_LIMIT} autoCapitalize="words" autoComplete="username" />
          </label>
          <label>
            <span className="input-label">Senha</span>
            <input className="input" name="password" type="password" value={password} onChange={event => setPassword(event.target.value)} maxLength={TEXT_LIMIT} autoComplete="current-password" aria-describedby="login-hint" />
          </label>
          <p id="login-hint" className="text-muted">O mesmo usuário e a mesma senha (ou código) de /personagem entrar, no Discord.</p>
          <ErrorNotice text={error} />
          <button type="submit" className="btn btn-primary btn-lg" disabled={isBusy || !username.trim() || !password.trim()}>{isBusy ? 'Entrando...' : 'Entrar na mesa'}</button>
        </form>
      </div>
    </main>
  )
}

function ErrorNotice({ text }: { text: string }) {
  if (!text) return null
  return <div className="notice" role="alert"><Glyph name="alerta" size={18} /> {text}</div>
}

function AddressFields({ address, onChange }: { address: TableAddress, onChange: (changes: Partial<TableAddress>) => void }) {
  const { host, port, isOnline, online } = address

  return (
    <>
      <div className="segmented" role="group" aria-label="Onde está a mesa">
        {PLACES.map(([place, label]) => (
          <button key={label} type="button" className={isOnline === place ? 'is-on' : ''} aria-pressed={isOnline === place} onClick={() => onChange({ isOnline: place })}>{label}</button>
        ))}
      </div>
      {isOnline ? (
        <label>
          <span className="input-label">Endereço da mesa</span>
          <input className="input" value={online} onChange={event => onChange({ online: event.target.value })} placeholder="https://mesa.exemplo.com" inputMode="url" autoCapitalize="none" />
          <span className="text-muted">É o link que o Mestre mandou.</span>
        </label>
      ) : (
        <div className="gate-row">
          <label>
            <span className="input-label">Endereço do Mestre</span>
            <input className="input" value={host} onChange={event => onChange({ host: event.target.value })} placeholder="192.168.0.10" />
          </label>
          <label className="gate-port">
            <span className="input-label">Porta</span>
            <input className="input" type="number" value={port} onChange={event => onChange({ port: event.target.value })} min={1} max={65535} />
          </label>
        </div>
      )}
    </>
  )
}
