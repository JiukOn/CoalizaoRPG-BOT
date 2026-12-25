import { useState } from 'react'
import { ALL_EFFECTS } from '@data/effects/index.js'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName, getI18nText } from '@shared/utils/entityFormatting.js'
import { escapeArea } from '../../rules/area.ts'
import { rollDice } from '../../rules/dice.ts'
import type { ActiveEffect } from '../../rules/effects.ts'
import type { Entity } from '../../rules/entity.ts'
import { parseDamageFormula } from '../../rules/equipment.ts'
import styles from './Generators.module.css'

type Kind = 'damage' | 'heal' | 'effect'

interface Target {
  entity: Entity & { tableId: number; name: string | object | null }
  metersToLeave: number
}

export interface AreaOutcome {
  kind: Kind
  amount: number
  effect: ActiveEffect | null
  tableIds: number[]
  summary: string
}

interface Props {
  targets: Target[]
  onClose: () => void
  onApply: (outcome: AreaOutcome) => void
}

const KINDS: { id: Kind; label: string }[] = [
  { id: 'damage', label: 'Dano' },
  { id: 'heal', label: 'Cura' },
  { id: 'effect', label: 'Efeito' },
]

const EFFECTS = (ALL_EFFECTS as (ActiveEffect & { id: string })[])
  .map(effect => ({ ...effect, label: getI18nText(effect.name) }))
  .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))

export default function AreaAttack({ targets, onClose, onApply }: Props) {
  const [kind, setKind] = useState<Kind>('damage')
  const [formula, setFormula] = useState('2d4')
  const [amount, setAmount] = useState(6)
  const [effectId, setEffectId] = useState(EFFECTS[0]!.id)
  const [turns, setTurns] = useState('')
  const [attackTotal, setAttackTotal] = useState(12)
  const [spared, setSpared] = useState<number[]>([])
  const [reports, setReports] = useState<Record<number, string>>({})

  const hit = targets.filter(({ entity }) => !spared.includes(entity.tableId))
  const dice = parseDamageFormula(formula)

  function rollAmount() {
    if (!dice) return
    setAmount(Math.max(0, rollDice(dice.count, dice.faces).reduce((sum, value) => sum + value, 0) + dice.modifier))
  }

  function testEscape() {
    const results = targets.map(({ entity, metersToLeave }) => ({ tableId: entity.tableId, ...escapeArea(entity, metersToLeave, attackTotal) }))
    setSpared(results.filter(({ escaped }) => escaped).map(({ tableId }) => tableId))
    setReports(Object.fromEntries(results.map(({ tableId, message }) => [tableId, message])))
  }

  function toggle(tableId: number) {
    setSpared(current => (current.includes(tableId) ? current.filter(id => id !== tableId) : [...current, tableId]))
  }

  function apply() {
    const chosen = EFFECTS.find(option => option.id === effectId)!
    const effect = kind === 'effect' ? { ...chosen, turnsRemaining: Number(turns) || null, turnsActive: 0 } : null
    const result = { damage: `${amount} de dano`, heal: `${amount} de cura`, effect: chosen.label }[kind]
    onApply({
      kind,
      amount,
      effect,
      tableIds: hit.map(({ entity }) => entity.tableId),
      summary: [
        `Área: ${result} em ${hit.map(({ entity }) => getEntityName(entity.name)).join(', ')}.`,
        ...targets.filter(({ entity }) => reports[entity.tableId]).map(({ entity }) => `${getEntityName(entity.name)}: ${reports[entity.tableId]}`),
      ].join('\n'),
    })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Efeito em área">
      <div className={styles.form}>
        <div className="segmented" role="group" aria-label="O que a área faz">
          {KINDS.map(option => (
            <button key={option.id} type="button" className={kind === option.id ? 'is-on' : ''} aria-pressed={kind === option.id} onClick={() => setKind(option.id)}>{option.label}</button>
          ))}
        </div>
        {kind === 'effect' ? (
          <div className={styles.fields}>
            <label>
              <span className="input-label">Efeito</span>
              <select className="input select" value={effectId} onChange={event => setEffectId(event.target.value)}>
                {EFFECTS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label>
              <span className="input-label">Turnos</span>
              <input className="input" type="number" min="1" placeholder="Sem prazo" value={turns} onChange={event => setTurns(event.target.value)} />
            </label>
          </div>
        ) : (
          <div className={styles.fields}>
            <label>
              <span className="input-label">Valor</span>
              <input className="input" type="number" min="0" value={amount} onChange={event => setAmount(Math.max(0, Number(event.target.value)))} />
            </label>
            <label>
              <span className="input-label">Dado</span>
              <input className="input" value={formula} onChange={event => setFormula(event.target.value)} />
            </label>
            <button type="button" className="btn btn-secondary" disabled={!dice} onClick={rollAmount}>Rolar {formula}</button>
          </div>
        )}
        {kind !== 'heal' && (
          <div className={styles.fields}>
            <label>
              <span className="input-label">Total do ataque</span>
              <input className="input" type="number" value={attackTotal} onChange={event => setAttackTotal(Number(event.target.value))} />
            </label>
            <button type="button" className="btn btn-secondary" onClick={testEscape}>Testar fuga e esquiva</button>
          </div>
        )}
        <fieldset className={styles.targets}>
          <legend>Quem é atingido</legend>
          {targets.length === 0 && <p>Ninguém está dentro da área.</p>}
          {targets.map(({ entity, metersToLeave }) => (
            <label key={entity.tableId}>
              <input type="checkbox" checked={!spared.includes(entity.tableId)} onChange={() => toggle(entity.tableId)} />
              <span>{getEntityName(entity.name)}</span>
              <small>{reports[entity.tableId] ?? `${metersToLeave} m para sair`}</small>
            </label>
          ))}
        </fieldset>
        <div className={styles.actions}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={hit.length === 0} onClick={apply}>Aplicar em {hit.length}</button>
        </div>
      </div>
    </Modal>
  )
}
