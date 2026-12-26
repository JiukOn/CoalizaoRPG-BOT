import { useState } from 'react'
import { getAbilityName } from '@shared/utils/abilityCatalog.js'
import { getMoney, setMoney } from '@shared/utils/money.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getWornItems, wearItem } from '../../rules/durability.ts'
import type { WornItem } from '../../rules/durability.ts'
import { getEntityKind } from '../../rules/entity.ts'
import type { Entity } from '../../rules/entity.ts'
import type { ItemsById } from '../../rules/equipment.ts'
import { REPAIR_NAMES, getHighestPrice, getRepairAbilities, repairItem } from '../../rules/repair.ts'
import { Section } from './catalog/Sheet.tsx'

type TableEntity = Entity & { tableId: number; name: string | object }

interface Props {
  entity: TableEntity
  others: TableEntity[]
  itemsById: ItemsById
  onUpdate: (id: number, changes: Partial<Entity>) => void
  onLog: (message: string) => void
}

export default function EquipmentWear({ entity, others, itemsById, onUpdate, onLog }: Props) {
  const [chosen, setChosen] = useState('')
  const [charges, setCharges] = useState(getEntityKind(entity) === 'hero')
  const money = getMoney(entity)
  const worn = getWornItems(entity, itemsById)
  if (worn.length === 0) return null

  const repairs = others.flatMap(artisan => getRepairAbilities(artisan).map(ability => ({
    key: `${artisan.tableId}-${ability}`,
    ability,
    artisan: getEntityName(artisan.name),
  })))
  const repair = repairs.find(option => option.key === chosen) ?? repairs[0]

  function wear(target: WornItem) {
    const { changes, message } = wearItem(entity, target, itemsById)
    onUpdate(entity.tableId, changes)
    onLog(`${getEntityName(entity.name)}: ${message}`)
  }

  function fix(target: WornItem) {
    if (!repair) return
    const { changes, message, price } = repairItem(entity, target, itemsById, repair.ability)
    const cost = charges ? price : 0
    onUpdate(entity.tableId, { ...changes, ...(cost > 0 ? setMoney(money - cost) : {}) })
    onLog(`${repair.artisan} conserta para ${getEntityName(entity.name)}. ${message}${cost > 0 ? ` Custou ${cost} ₾.` : ''}`)
  }

  const isTooExpensive = (target: WornItem) => Boolean(repair) && charges && money < getHighestPrice(target, repair!.ability)

  return (
    <Section title="Durabilidade">
      {repair ? (
        <>
          <label>
            <span className="input-label">Quem conserta</span>
            <select className="input select" value={repair.key} onChange={event => setChosen(event.target.value)}>
              {repairs.map(option => <option key={option.key} value={option.key}>{option.artisan}, {getAbilityName(option.ability)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-sm" style={{ marginBlock: 6 }}>
            <input type="checkbox" checked={charges} onChange={event => setCharges(event.target.checked)} />
            Cobrar 5 ₾ por ponto devolvido (tem {money} ₾)
          </label>
        </>
      ) : (
        <p>Ninguém na mesa pode consertar. Precisa de {REPAIR_NAMES}.</p>
      )}
      {worn.map(entry => {
        const name = getEntityName(entry.item.name)
        return (
          <div key={entry.slot} className="flex items-center gap-sm" style={{ marginBlock: 6 }}>
            <span style={{ flex: 1 }}>{name}: {entry.dp === 0 ? 'quebrado' : `${entry.dp}/${entry.dpMax}`}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={entry.dp === 0} onClick={() => wear(entry)} aria-label={`Desgastar ${name}`}>Desgastar</button>
            <button type="button" className="btn btn-secondary btn-sm" title={isTooExpensive(entry) ? 'Dinheiro insuficiente' : undefined} disabled={!repair || entry.dp === entry.dpMax || isTooExpensive(entry)} onClick={() => fix(entry)} aria-label={`Consertar ${name}`}>Consertar</button>
          </div>
        )
      })}
    </Section>
  )
}
