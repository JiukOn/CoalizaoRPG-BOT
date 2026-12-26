import { useState, type FormEvent } from 'react'
import { Glyph } from '../ui/Glyph.tsx'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { getFinalAttribute } from '../../rules/attributes.ts'
import { calculateMaxWeight, calculateTotalWeight, getCarriedWeight, getEncumbranceStatus } from '../../rules/carry.ts'
import { findItemSlot } from '../../rules/equipment.ts'
import { playSound } from '../sound/effects.ts'
import { ITEMS_BY_ID } from './items.ts'
import type { BagEntry, TableEntity } from './session.ts'
import sheet from './Sheet.module.css'
import styles from './Windows.module.css'

interface Props {
  entity: TableEntity
  onAction: (action: PlayerActionInput) => void
}

type NewItem = Omit<Extract<PlayerActionInput, { kind: 'addItem' }>, 'kind'>

const TYPES: [NewItem['type'], string][] = [
  ['weapon', 'Arma'], ['armor', 'Armadura'], ['shield', 'Escudo'], ['accessory', 'Acessório'], ['consumable', 'Consumível'], ['misc', 'Geral'],
]

export default function Bag({ entity, onAction }: Props) {
  const [isAdding, setIsAdding] = useState(false)
  const items = entity.inventory ?? []
  const limit = calculateMaxWeight(getFinalAttribute(entity, 'frc'))
  const load = calculateTotalWeight(items)
  const { label, color } = getEncumbranceStatus(load, limit)

  return (
    <section className={sheet.stack}>
      <div className={sheet.row}>
        <h3>Mochila</h3>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={isAdding} onClick={() => setIsAdding(!isAdding)}><Glyph name={isAdding ? 'min' : 'mais'} size={14} /> Adicionar item</button>
      </div>
      <div>
        <div className={sheet.row}><span style={{ color }}>{label}</span><span className="text-muted">{load} de {limit} kg</span></div>
        <div className={sheet.bar}><span style={{ width: `${Math.min(100, load / limit * 100)}%`, background: color }} /></div>
      </div>
      {isAdding && <NewItemForm onAdd={item => { onAction({ kind: 'addItem', ...item }); setIsAdding(false) }} />}
      {items.length === 0 && <p className="text-muted">Sua mochila está vazia.</p>}
      <ul className={`${styles.list} ${styles.bag}`}>
        {items.map((item, index) => <BagRow key={`${index}-${item.id}`} item={item} index={index} onAction={onAction} />)}
      </ul>
    </section>
  )
}

function BagRow({ item, index, onAction }: { item: BagEntry, index: number, onAction: Props['onAction'] }) {
  const quantity = Number(item.quantity) || 1
  const entry = { index, itemId: item.id }
  const setQuantity = (next: number) => onAction({ kind: 'setQuantity', ...entry, quantity: next })

  return (
    <li>
      <span><strong>{item.name}</strong><small>Ocupa {getCarriedWeight(item.weight) * quantity} kg</small></span>
      <div className={styles.quantity}>
        <button type="button" className="btn btn-ghost btn-icon" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} aria-label={`Diminuir ${item.name}`}><Glyph name="min" size={14} /></button>
        <strong>{quantity}</strong>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => setQuantity(quantity + 1)} aria-label={`Aumentar ${item.name}`}><Glyph name="mais" size={14} /></button>
      </div>
      {findItemSlot(item, ITEMS_BY_ID) && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { playSound('turn_alert'); onAction({ kind: 'equip', ...entry }) }} aria-label={`Equipar ${item.name}`}>Equipar</button>
      )}
      <button type="button" className="btn btn-ghost btn-icon" onClick={() => onAction({ kind: 'dropItem', ...entry })} aria-label={`Remover ${item.name}`}><Glyph name="lixeira" size={16} /></button>
    </li>
  )
}

function NewItemForm({ onAdd }: { onAdd: (item: NewItem) => void }) {
  const [name, setName] = useState('')
  const [weight, setWeight] = useState('1')
  const [type, setType] = useState<NewItem['type']>('misc')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAdd({ name: name.trim(), weight: Math.max(0, Number(weight) || 0), type })
  }

  return (
    <form className={styles.newItem} onSubmit={submit}>
      <input className="input" value={name} onChange={event => setName(event.target.value)} aria-label="Nome do item" placeholder="Nome do item" maxLength={60} autoFocus />
      <label><span className="input-label">Peso (kg)</span><input className="input" type="number" step="0.1" min="0" max="10000" value={weight} onChange={event => setWeight(event.target.value)} /></label>
      <label>
        <span className="input-label">Tipo</span>
        <select className="input select" value={type} onChange={event => setType(event.target.value as NewItem['type'])}>
          {TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Guardar na mochila</button>
    </form>
  )
}
