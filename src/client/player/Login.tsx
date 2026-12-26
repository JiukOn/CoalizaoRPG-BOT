import { useEffect, useState, type FormEvent } from 'react'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { findServer } from '../serverAddress.ts'
import { cleanCode, CODE_LENGTH, findHeroes, getTableUrl, joinTable, readInvite, type ConnectionMode, type HeroChoice, type TableAddress } from './login.ts'
import type { PlayerSession } from './session.ts'

interface Props {
  onConnect: (session: PlayerSession) => void
}

interface FoundTable {
  url: string
  code: string
  heroes: HeroChoice[]
}

const MODES: [ConnectionMode, string][] = [['local', 'Mesma rede'], ['relay', 'Pela internet']]
const NAME_LIMIT = 40

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.')

export default function Login({ onConnect }: Props) {
  const [page] = useState(() => findServer(window.location))
  const [invite] = useState(() => readInvite(window.location))
  const isInvited = invite.code.length === CODE_LENGTH
  const [code, setCode] = useState(invite.code)
  const [address, setAddress] = useState<TableAddress>({ mode: invite.server ? 'custom' : 'local', host: page.host, port: page.port, relay: '', custom: invite.server })
  const [table, setTable] = useState<FoundTable | null>(null)
  const [isBusy, setIsBusy] = useState(isInvited)
  const [error, setError] = useState('')

  const search = async (campaignCode: string) => {
    const url = getTableUrl(address, page)
    return { url, code: campaignCode, heroes: await findHeroes(url, campaignCode) }
  }

  useEffect(() => {
    if (!isInvited) return
    let isCurrent = true
    search(invite.code)
      .then(found => { if (isCurrent) setTable(found) })
      .catch(reason => { if (isCurrent) setError(messageOf(reason)) })
      .finally(() => { if (isCurrent) setIsBusy(false) })
    return () => { isCurrent = false }
  }, [])

  const attempt = async (work: () => Promise<void>) => {
    setError('')
    setIsBusy(true)
    try {
      await work()
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setIsBusy(false)
    }
  }

  const findTable = (event: FormEvent) => {
    event.preventDefault()
    if (code.length !== CODE_LENGTH) {
      setError(`O código da campanha tem ${CODE_LENGTH} letras e números.`)
      return
    }
    void attempt(async () => setTable(await search(code)))
  }

  return (
    <main className="gate">
      <div className={`gate-inner ${table ? '' : 'narrow'}`}>
        <header className="gate-title">
          <Glyph name="d20" size={64} color="var(--enemy)" />
          <div>
            <h1>Coalizão</h1>
            <p>{table ? 'Quem senta à mesa hoje?' : 'A mesa está posta. Só falta você.'}</p>
          </div>
        </header>
        {table ? (
          <HeroForm
            heroes={table.heroes}
            invitedName={invite.name}
            isBusy={isBusy}
            error={error}
            onBack={() => { setTable(null); setError('') }}
            onChange={() => setError('')}
            onJoin={(hero, password) => attempt(async () => onConnect(await joinTable(table.url, table.code, hero, password)))}
          />
        ) : (
          <form className="plate gate-card" onSubmit={findTable}>
            <label>
              <span className="input-label">Código da campanha</span>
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
            <AddressFields address={address} onChange={changes => { setAddress(current => ({ ...current, ...changes })); setError('') }} />
            <ErrorNotice text={error} />
            <button type="submit" className="btn btn-primary btn-lg" disabled={isBusy}>{isBusy ? 'Procurando a mesa...' : 'Encontrar a mesa'}</button>
          </form>
        )}
      </div>
    </main>
  )
}

function ErrorNotice({ text }: { text: string }) {
  if (!text) return null
  return <div className="notice" role="alert"><Glyph name="alerta" size={18} /> {text}</div>
}

function AddressFields({ address, onChange }: { address: TableAddress, onChange: (changes: Partial<TableAddress>) => void }) {
  const { mode, host, port, relay, custom } = address
  const isCustom = mode === 'custom'

  return (
    <>
      <div className="segmented" role="group" aria-label="Tipo de conexão">
        {MODES.map(([id, label]) => (
          <button key={id} type="button" className={mode === id ? 'is-on' : ''} aria-pressed={mode === id} onClick={() => onChange({ mode: id })}>{label}</button>
        ))}
      </div>
      {mode === 'relay' && (
        <label>
          <span className="input-label">Endereço da sala</span>
          <input className="input" type="url" value={relay} onChange={event => onChange({ relay: event.target.value })} placeholder="wss://meu-relay.railway.app" />
          <span className="text-muted">O Mestre tem esse endereço.</span>
        </label>
      )}
      {mode === 'local' && (
        <div className="gate-row">
          <label>
            <span className="input-label">Endereço do Mestre</span>
            <input className="input" value={host} onChange={event => onChange({ host: event.target.value })} placeholder="192.168.0.10" />
          </label>
          <label className="gate-port">
            <span className="input-label">Porta</span>
            <input className="input" type="number" value={port} onChange={event => onChange({ port: event.target.value })} min={1024} max={65535} />
          </label>
        </div>
      )}
      <div>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={isCustom} onClick={() => onChange({ mode: isCustom ? 'local' : 'custom' })}>
          <Glyph name={isCustom ? 'acima' : 'abaixo'} size={14} /> Usar outro servidor
        </button>
        {isCustom && (
          <label>
            <span className="input-label">Endereço do servidor</span>
            <input className="input" value={custom} onChange={event => onChange({ custom: event.target.value })} placeholder="ws://meuservidor.com:4000" />
          </label>
        )}
      </div>
    </>
  )
}

interface HeroFormProps {
  heroes: HeroChoice[]
  invitedName: string
  isBusy: boolean
  error: string
  onBack: () => void
  onChange: () => void
  onJoin: (hero: { id: string | number | null, name: string }, password: string) => void
}

function HeroForm({ heroes, invitedName, isBusy, error, onBack, onChange, onJoin }: HeroFormProps) {
  const [chosenId, setChosenId] = useState(() => (heroes.find(({ name }) => name === invitedName) ?? heroes[0])?.id ?? null)
  const [name, setName] = useState(invitedName)
  const [password, setPassword] = useState('')
  const hero = heroes.find(({ id }) => id === chosenId)
  const isMissingPassword = Boolean(hero?.hasPassword) && !password.trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onJoin(hero ?? { id: null, name }, password.trim())
  }

  return (
    <form className="plate gate-card" onSubmit={submit}>
      {heroes.length > 0 ? (
        <div className="hero-grid" role="group" aria-label="Escolha seu herói">
          {heroes.map(choice => (
            <button key={choice.id} type="button" className="hero-choice" aria-pressed={choice.id === chosenId} onClick={() => { setChosenId(choice.id); setPassword(''); onChange() }}>
              <EntityMark entity={{ ...choice, entityType: 'hero' }} size={74} />
              <strong>{choice.name}</strong>
              <small>Nível {choice.level || 1}</small>
              {choice.hasPassword && <Glyph name="cadeado" size={16} />}
            </button>
          ))}
        </div>
      ) : (
        <label>
          <span className="input-label">Nome do seu herói</span>
          <input className="input" value={name} onChange={event => setName(event.target.value)} autoFocus maxLength={NAME_LIMIT} />
        </label>
      )}
      {hero?.hasPassword && (
        <label>
          <span className="input-label">Senha de {hero.name}</span>
          <input className="input" type="password" value={password} onChange={event => setPassword(event.target.value)} autoFocus />
        </label>
      )}
      <ErrorNotice text={error} />
      <div className="gate-row">
        <button type="button" className="btn btn-secondary btn-lg" disabled={isBusy} onClick={onBack}>Voltar</button>
        <button type="submit" className="btn btn-primary btn-lg gate-grow" disabled={isBusy || isMissingPassword || !(hero?.name ?? name).trim()}>{isBusy ? 'Entrando...' : 'Entrar na mesa'}</button>
      </div>
    </form>
  )
}
