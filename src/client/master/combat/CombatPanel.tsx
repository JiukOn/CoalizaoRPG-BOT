import { useState } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getFinalAttribute } from '../../../rules/attributes.ts'
import { getWeaponDamage, parseDamageFormula, resolveAttack, resolveDodge, type AttackType } from '../../../rules/combat.ts'
import { classifyD20 } from '../../../rules/dice.ts'
import { wearAttackerWeapon, wearDefenderGear } from '../../../rules/durability.ts'
import { canAct, isHelpless } from '../../../rules/effects.ts'
import type { Item } from '../../../rules/equipment.ts'
import { isUnconscious } from '../../../rules/nearDeath.ts'
import { getLoaded, isOutOfProjectiles, listProjectiles, spendProjectile } from '../../../rules/projectiles.ts'
import { playSound } from '../../sound.ts'
import { recordAttack } from '../metrics/tableLog.ts'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import styles from './Combat.module.css'

interface Props {
  beings: TableBeing[]
  sessionCode: string
  onUpdate: UpdateBeing
  onDamage: (tableId: number, amount: number) => void
  onLog: WriteLog
}

type Resolved = ReturnType<typeof resolveAttack>

interface Result {
  attack: Resolved
  outcome: 'hit' | 'caught' | 'missed' | 'dodged' | 'applied'
}

const ITEMS_BY_ID = new Map((BASE_ITEMS as Item[]).map(item => [item.id ?? '', item]))
const TYPES: { id: AttackType, label: string, icon: string, hint: string }[] = [
  { id: 'melee', label: 'Corpo a corpo', icon: 'corpo', hint: 'FRC contra a defesa de FRC' },
  { id: 'ranged', label: 'À distância', icon: 'distancia', hint: 'PRE contra a defesa de FRC' },
  { id: 'magic', label: 'Energia', icon: 'raio', hint: 'ENR contra a defesa de RES' },
]
const OUTCOMES: Record<Result['outcome'], string> = { hit: 'Acertou', caught: 'Acertou, e a esquiva falhou', applied: 'Acertou, e o dano já foi aplicado', missed: 'Errou', dodged: 'O defensor esquivou' }

const signed = (value: number) => (value >= 0 ? `+${value}` : String(value))

function getObstacle(attacker: TableBeing | undefined, defender: TableBeing | undefined, type: AttackType, formula: string): string {
  if (!attacker || !defender) return 'Escolha quem ataca e quem defende.'
  if (attacker === defender) return 'Escolha duas pessoas diferentes.'
  if (isUnconscious(attacker) || !canAct(attacker)) return `${getEntityName(attacker.name)} não pode agir agora.`
  if (type === 'ranged' && isOutOfProjectiles(attacker)) return `${getEntityName(attacker.name)} está sem projéteis.`
  if (formula.trim() && !parseDamageFormula(formula)) return 'Escreva o dado de dano como 1d4+2.'
  return ''
}

export default function CombatPanel({ beings, sessionCode, onUpdate, onDamage, onLog }: Props) {
  const [attackerId, setAttackerId] = useState('')
  const [defenderId, setDefenderId] = useState('')
  const [type, setType] = useState<AttackType>('melee')
  const [formula, setFormula] = useState('')
  const [extraDefense, setExtraDefense] = useState('0')
  const [result, setResult] = useState<Result | null>(null)

  const find = (id: string) => beings.find(({ tableId }) => String(tableId) === id)
  const [attacker, defender] = [find(attackerId), find(defenderId)]
  const obstacle = getObstacle(attacker, defender, type, formula)
  const projectiles = type === 'ranged' && attacker ? listProjectiles(attacker, ITEMS_BY_ID) : []

  const change = <Value,>(set: (value: Value) => void) => (value: Value) => {
    set(value)
    setResult(null)
  }

  const take = (being: TableBeing, step: { changes: object, message: string } | null, separator: string) => {
    if (!step) return
    onUpdate(being.tableId, step.changes)
    onLog(`${getEntityName(being.name)}${separator}${step.message}`)
  }

  const resolve = () => {
    if (!attacker || !defender) return
    const attack = resolveAttack({ attacker, defender, attackType: type, damageFormula: formula, defenseBonus: Number(extraDefense) || 0 })
    const [striker, target] = [getEntityName(attacker.name), getEntityName(defender.name)]
    const details = `${attack.typeLabel}: ${attack.attackTotal} contra defesa ${attack.defense}`
    playSound(attack.hit ? 'combat_hit' : 'combat_miss')
    onLog(`${striker} ${attack.hit ? 'acertou' : 'errou'} ${target}. ${details}${attack.hit ? `, ${attack.damage} de dano` : ''}.`)
    attack.notes.forEach(note => onLog(`${striker}: ${note}.`))
    if (attack.selfDamage > 0) onDamage(attacker.tableId, attack.selfDamage)
    if (type === 'ranged') take(attacker, spendProjectile(attacker), ' ')
    take(attacker, wearAttackerWeapon(attacker, attack, ITEMS_BY_ID), ': ')
    recordAttack(sessionCode, { attacker: striker, target, attackType: type, attackRoll: attack.attackRoll, hit: attack.hit, damage: attack.damage, details })
    setResult({ attack, outcome: attack.hit ? 'hit' : 'missed' })
  }

  const apply = () => {
    if (!result || !defender) return
    onDamage(defender.tableId, result.attack.damage)
    take(defender, wearDefenderGear(defender, result.attack, ITEMS_BY_ID), ': ')
    setResult({ ...result, outcome: 'applied' })
  }

  const dodge = () => {
    if (!result || !defender) return
    const { dodgeRoll, dodgeTotal, dodged } = resolveDodge(getFinalAttribute(defender, 'dex'), result.attack.attackTotal)
    onLog(`${getEntityName(defender.name)} ${dodged ? 'esquivou' : 'não esquivou'}: ${dodgeTotal} em DEX (dado ${dodgeRoll}) contra ${result.attack.attackTotal}.`)
    setResult({ ...result, outcome: dodged ? 'dodged' : 'caught' })
  }

  return (
    <div className={styles.panel}>
      <div className={styles.fields}>
        <BeingSelect label="Quem ataca" beings={beings} value={attackerId} onChange={change(setAttackerId)} />
        <BeingSelect label="Quem defende" beings={beings} value={defenderId} onChange={change(setDefenderId)} />
      </div>
      <div className="segmented" role="group" aria-label="Tipo de ataque">
        {TYPES.map(({ id, label, icon, hint }) => (
          <button key={id} type="button" className={type === id ? 'is-on' : ''} aria-pressed={type === id} title={hint} onClick={() => change(setType)(id)}><Glyph name={icon} size={16} /> {label}</button>
        ))}
      </div>
      {projectiles.length > 0 && attacker && (
        <label>
          <span className="input-label">Projétil</span>
          <select
            className="input select"
            value={attacker.projectile?.id ?? ''}
            onChange={event => { onUpdate(attacker.tableId, { projectile: projectiles.find(({ id }) => id === event.target.value) ?? null }); setResult(null) }}
          >
            <option value="">Nenhum, usa a arma</option>
            {projectiles.map(({ id, name, damage, quantity }) => <option key={id} value={id}>{name} ({damage}), {quantity}</option>)}
          </select>
        </label>
      )}
      <div className={styles.fields}>
        <label><span className="input-label">Dado de dano</span><input className="input" value={formula} onChange={event => change(setFormula)(event.target.value)} placeholder={(type === 'ranged' && getLoaded(attacker)?.damage) || getWeaponDamage(attacker) || '1d4'} /></label>
        <label><span className="input-label">Defesa extra</span><input className="input" type="number" value={extraDefense} onChange={event => change(setExtraDefense)(event.target.value)} /></label>
      </div>
      <button type="button" className="btn btn-primary" onClick={resolve} disabled={obstacle !== ''}>Resolver ataque</button>
      {!result && obstacle && <p className="text-muted">{obstacle}</p>}
      {result && defender && <AttackResult result={result} defender={defender} onApply={apply} onDodge={dodge} />}
    </div>
  )
}

interface BeingSelectProps {
  label: string
  beings: TableBeing[]
  value: string
  onChange: (id: string) => void
}

function BeingSelect({ label, beings, value, onChange }: BeingSelectProps) {
  return (
    <label>
      <span className="input-label">{label}</span>
      <select className="input select" value={value} onChange={event => onChange(event.target.value)}>
        <option value="">{beings.length > 0 ? 'Escolha' : 'Ninguém na mesa'}</option>
        {beings.map(({ tableId, name }) => <option key={tableId} value={tableId}>{getEntityName(name)}</option>)}
      </select>
    </label>
  )
}

interface AttackResultProps {
  result: Result
  defender: TableBeing
  onApply: () => void
  onDodge: () => void
}

function AttackResult({ result: { attack, outcome }, defender, onApply, onDodge }: AttackResultProps) {
  const name = getEntityName(defender.name)
  return (
    <section className={styles.result} data-outcome={outcome} role="status">
      <strong>{OUTCOMES[outcome]}</strong>
      <p>{attack.attackRoll} {signed(attack.attackBonus)} de {attack.attackAttr.toUpperCase()} = <b>{attack.attackTotal}</b> ({classifyD20(attack.attackRoll).label}), contra defesa {attack.defense}</p>
      {'damageFormula' in attack && (
        <p>Dano {attack.damage}: {attack.damageRoll} em {attack.damageFormula}, {signed(attack.damageBonus)} de bônus{attack.weaknessLoss > 0 ? `, menos ${attack.weaknessLoss} de Fraqueza` : ''}, menos {attack.defense} de defesa</p>
      )}
      {(outcome === 'hit' || outcome === 'caught') && (
        <div className={styles.fields}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onApply}>Aplicar {attack.damage} em {name}</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={outcome === 'caught' || isHelpless(defender)} onClick={onDodge} title="1d20 + DEX contra o total do ataque">Testar esquiva</button>
        </div>
      )}
    </section>
  )
}
