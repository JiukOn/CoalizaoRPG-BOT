import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getWornItems, repairItem, wearItem } from '../../rules/durability.ts'
import type { WornItem } from '../../rules/durability.ts'
import type { Entity } from '../../rules/entity.ts'
import type { ItemsById } from '../../rules/equipment.ts'

interface Props {
  entity: Entity & { tableId: number; name: string | object }
  itemsById: ItemsById
  onUpdate: (id: number, changes: Partial<Entity>) => void
  onLog: (message: string) => void
}

export default function EquipmentWear({ entity, itemsById, onUpdate, onLog }: Props) {
  const worn = getWornItems(entity, itemsById)
  if (worn.length === 0) return null

  function change(action: typeof wearItem, target: WornItem) {
    const { changes, message } = action(entity, target, itemsById)
    onUpdate(entity.tableId, changes as Partial<Entity>)
    onLog(`${getEntityName(entity.name)}: ${message}`)
  }

  return (
    <section>
      <h4 style={{ margin: '0 0 6px' }}>Durabilidade</h4>
      {worn.map(entry => {
        const name = getEntityName(entry.item.name)
        return (
          <div key={entry.slot} className="flex items-center gap-sm" style={{ marginBottom: 6 }}>
            <span style={{ flex: 1 }}>{name}: {entry.dp === 0 ? 'quebrado' : `${entry.dp}/${entry.dpMax}`}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={entry.dp === 0} onClick={() => change(wearItem, entry)} aria-label={`Desgastar ${name}`}>Desgastar</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={entry.dp === entry.dpMax} onClick={() => change(repairItem, entry)} aria-label={`Consertar ${name}`}>Consertar</button>
          </div>
        )
      })}
    </section>
  )
}
