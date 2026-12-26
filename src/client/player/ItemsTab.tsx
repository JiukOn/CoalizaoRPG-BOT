import { Glyph } from '@shared/icons/index.jsx'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import Bag from './Bag.tsx'
import Equipment from './Equipment.tsx'
import type { TableEntity } from './session.ts'
import styles from './Sheet.module.css'

interface Props {
  entity: TableEntity | null
  onAction: (action: PlayerActionInput) => void
  onOpenMerchant: () => void
  onOpenWorkshop: () => void
}

export default function ItemsTab({ entity, onAction, onOpenMerchant, onOpenWorkshop }: Props) {
  if (!entity) return <p className="text-muted">Seus itens aparecem quando o Mestre colocar seu herói na mesa.</p>

  return (
    <div className={styles.stack}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenMerchant}><Glyph name="loja" size={16} /> Mercador</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenWorkshop}><Glyph name="oficina" size={16} /> Oficina</button>
      </div>
      <Equipment entity={entity} onUnequip={slot => onAction({ kind: 'unequip', slot })} />
      <Bag entity={entity} onAction={onAction} />
    </div>
  )
}
