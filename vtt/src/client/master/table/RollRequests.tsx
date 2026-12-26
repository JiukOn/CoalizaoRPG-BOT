import { useState, type FormEvent } from 'react'
import { MAX_DIFFICULTY, MAX_REASON, type RollRequest, type RollRequestInput } from '../../../protocol/rollRequests.ts'
import { ATTRIBUTES, type Attribute } from '../../../rules/attributes.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import type { ConnectedPlayer } from '../connection/useServer.ts'
import styles from './Table.module.css'

interface Props {
  players: ConnectedPlayer[]
  requests: RollRequest[]
  problem: string
  onRequest: (request: RollRequestInput) => void
  onCancel: (id: string) => void
}

type Mode = RollRequestInput['mode']

const MODES: [Mode, string][] = [['disadvantage', 'Desvantagem'], ['normal', 'Normal'], ['advantage', 'Vantagem']]
const DIFFICULTIES: [number, string][] = [[8, 'Fácil'], [12, 'Comum'], [16, 'Complexa'], [18, 'Oculta']]

const nameOf = (attribute: Attribute) => ATTRIBUTES.find(({ key }) => key === attribute)!.name

function describe({ total, isSuccess }: RollRequest['heroes'][number]) {
  if (total === undefined) return 'ainda não rolou'
  if (isSuccess === undefined) return `${total}`
  return `${total}, ${isSuccess ? 'passou' : 'não passou'}`
}

export default function RollRequests({ players, requests, problem, onRequest, onCancel }: Props) {
  const [playerId, setPlayerId] = useState('')
  const [attribute, setAttribute] = useState<Attribute>('dex')
  const [mode, setMode] = useState<Mode>('normal')
  const [reason, setReason] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const isHere = players.some(({ id }) => id === playerId)

  const request = (event: FormEvent) => {
    event.preventDefault()
    onRequest({ playerIds: isHere ? [playerId] : [], attribute, mode, reason: reason.trim(), difficulty: difficulty ? Math.trunc(Number(difficulty)) : null })
    setReason('')
  }

  return (
    <div className={styles.stack}>
      <ul className={styles.requests} aria-label="Testes pedidos">
        {requests.map(({ id, attribute: asked, reason: why, difficulty: goal, heroes }) => (
          <li key={id}>
            <span>
              <strong>{nameOf(asked)}{goal === null ? '' : `, dificuldade ${goal}`}</strong>
              {why && <small>{why}</small>}
              {heroes.map(hero => <span key={hero.id}>{hero.name}: {describe(hero)}</span>)}
            </span>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => onCancel(id)} aria-label={`Tirar o teste de ${nameOf(asked)}`} title="Tirar da lista"><Glyph name="fechar" size={16} /></button>
          </li>
        ))}
      </ul>
      <form className={styles.stack} onSubmit={request}>
        <div className={styles.fields}>
          <label className="dice-field">Quem rola
            <select className="input select" value={isHere ? playerId : ''} onChange={event => setPlayerId(event.target.value)}>
              <option value="">Todos</option>
              {players.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="dice-field">Atributo
            <select className="input select" value={attribute} onChange={event => setAttribute(event.target.value as Attribute)}>
              {ATTRIBUTES.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        </div>
        <label className="dice-field">Motivo, que o jogador vê<input className="input" value={reason} maxLength={MAX_REASON} onChange={event => setReason(event.target.value)} placeholder="Escalar o muro" /></label>
        <label className="dice-field">Dificuldade, só você vê<input className="input" type="number" min={1} max={MAX_DIFFICULTY} value={difficulty} onChange={event => setDifficulty(event.target.value)} placeholder="Sem dificuldade" /></label>
        <div className="segmented" role="group" aria-label="Dificuldades comuns">
          {DIFFICULTIES.map(([value, label]) => <button key={value} type="button" className={difficulty === String(value) ? 'is-on' : ''} aria-pressed={difficulty === String(value)} onClick={() => setDifficulty(String(value))}>{label} {value}</button>)}
        </div>
        <div className="segmented" role="group" aria-label="Modo do teste">
          {MODES.map(([id, label]) => <button key={id} type="button" className={mode === id ? 'is-on' : ''} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
        </div>
        <button type="submit" className="btn btn-primary" disabled={players.length === 0}><Glyph name="d20" size={20} /> Pedir teste</button>
      </form>
      {players.length === 0 && <p className="text-muted">Ninguém entrou na mesa ainda.</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
