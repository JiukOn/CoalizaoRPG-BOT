import { useState } from 'react'
import { getTendencyName, toTendencyList } from '../../content/tendencies.ts'
import type { AskedRoll } from '../../protocol/rollRequests.ts'
import { ATTRIBUTES, getAttributeBonus } from '../../rules/attributes.ts'
import { Glyph } from '../ui/Glyph.tsx'
import type { TableEntity } from './session.ts'
import styles from './AskedRolls.module.css'

interface Props {
  requests: AskedRoll[]
  hero: TableEntity
  onRoll: (id: string, tendency: string | null) => void
}

const MODES = { normal: '', advantage: ', com vantagem', disadvantage: ', com desvantagem' }

const signed = (value: number) => (value >= 0 ? `+${value}` : String(value))

export default function AskedRolls({ requests, hero, onRoll }: Props) {
  const [tendency, setTendency] = useState('')
  const request = requests.at(-1)
  if (!request) return null
  const { name } = ATTRIBUTES.find(({ key }) => key === request.attribute)!
  const tendencies: string[] = toTendencyList(hero.tendencies)

  const roll = () => {
    onRoll(request.id, tendency || null)
    setTendency('')
  }

  return (
    <section className={`plate ${styles.asked}`} role="alert" aria-label="Teste pedido pelo Mestre">
      <p>
        O Mestre pediu um teste de <strong>{name}</strong>{MODES[request.mode]}
        {request.reason && <small>{request.reason}</small>}
      </p>
      {tendencies.length > 0 && (
        <select className="input select" aria-label="Tendência que combina com o teste" value={tendency} onChange={event => setTendency(event.target.value)}>
          <option value="">Sem tendência</option>
          {tendencies.map(id => <option key={id} value={id}>{getTendencyName(id)}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-primary" onClick={roll}><Glyph name="d20" size={20} /> Rolar {signed(getAttributeBonus(hero, request.attribute))}</button>
    </section>
  )
}
