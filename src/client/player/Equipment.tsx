import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getWornItems, type WornItem } from '../../rules/durability.ts'
import { EQUIPMENT_SLOTS, normalizeEquipment, resolveItem, type EquipmentSlot } from '../../rules/equipment.ts'
import { ITEMS_BY_ID } from './items.ts'
import type { TableEntity } from './session.ts'
import styles from './Windows.module.css'

interface Props {
  entity: TableEntity
  onUnequip: (slot: EquipmentSlot) => void
}

function Durability({ worn: { dp, dpMax } }: { worn: WornItem }) {
  if (dp === 0) return <small className={styles.broken}>Quebrado</small>
  return <small>Durabilidade {dp}/{dpMax}</small>
}

export default function Equipment({ entity, onUnequip }: Props) {
  const equipment = normalizeEquipment(entity.equipment)
  const wornItems = getWornItems(entity, ITEMS_BY_ID)

  return (
    <section>
      <h3>Equipamento</h3>
      <div className={styles.slots}>
        {EQUIPMENT_SLOTS.map(({ key, label }) => {
          const item = resolveItem(equipment[key], ITEMS_BY_ID)
          const worn = wornItems.find(({ slot }) => slot === key)
          const name = item && getEntityName(item.name)
          return (
            <div key={key} data-empty={!item}>
              <span>
                <small>{label}</small>
                <strong>{name || 'Vazio'}</strong>
                {item?.damage && <small>Dano {item.damage}</small>}
                {worn && <Durability worn={worn} />}
              </span>
              {item && <button type="button" className="btn btn-ghost btn-icon" onClick={() => onUnequip(key)} title="Desequipar" aria-label={`Desequipar ${name}`}><Glyph name="fechar" size={14} /></button>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
