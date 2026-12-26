import { BASE_ITEMS } from '@data/items/index.js'
import EquipmentSlots from '@player/components/character/EquipmentSlots.jsx'
import InventoryList from '@player/components/character/InventoryList.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { getFinalAttributes } from '../../rules/attributes.ts'
import { findItemSlot, type EquipmentSlot, type Item } from '../../rules/equipment.ts'
import { playSound } from '../sound.ts'
import type { TableEntity } from './session.ts'
import styles from './Sheet.module.css'

interface Props {
  entity: TableEntity | null
  onAction: (action: PlayerActionInput) => void
  onOpenMerchant: () => void
  onOpenWorkshop: () => void
}

interface BagItem {
  id: string
}

export const ITEMS_BY_ID = new Map((BASE_ITEMS as Item[]).map(item => [item.id ?? '', item]))

export default function ItemsTab({ entity, onAction, onOpenMerchant, onOpenWorkshop }: Props) {
  if (!entity) return <p className="text-muted">Seus itens aparecem quando o Mestre colocar seu herói na mesa.</p>

  return (
    <div className={styles.stack}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenMerchant}><Glyph name="loja" size={16} /> Mercador</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenWorkshop}><Glyph name="oficina" size={16} /> Oficina</button>
      </div>
      <EquipmentSlots equipment={entity.equipment} itemsById={ITEMS_BY_ID} onUnequipSlot={(slot: EquipmentSlot) => onAction({ kind: 'unequip', slot })} />
      <InventoryList
        items={entity.inventory ?? []}
        forceAttribute={getFinalAttributes(entity).frc}
        canEquip={(item: Item) => findItemSlot(item, ITEMS_BY_ID) !== null}
        onEquipItem={({ id }: BagItem, index: number) => {
          playSound('turn_alert')
          onAction({ kind: 'equip', index, itemId: id })
        }}
        onUpdateQuantity={({ id }: BagItem, index: number, quantity: number) => onAction({ kind: 'setQuantity', index, itemId: id, quantity })}
        onRemoveItem={({ id }: BagItem, index: number) => onAction({ kind: 'dropItem', index, itemId: id })}
        onAddItem={(item: Omit<Extract<PlayerActionInput, { kind: 'addItem' }>, 'kind'>) => onAction({ kind: 'addItem', ...item })}
      />
    </div>
  )
}
