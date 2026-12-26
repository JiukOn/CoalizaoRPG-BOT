import { BASE_MODIFICATIONS } from '@data/modifications/index.js'
import Modal from '@shared/components/Modal.jsx'
import { getMoney } from '@shared/utils/money.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { findEquippedWeapon } from '../../rules/equipment.ts'
import { MODIFICATION_PRICE, getWeaponModificationOptions, type Modification } from '../../rules/weaponModifications.ts'
import { playSound } from '../sound.ts'
import { ITEMS_BY_ID } from './items.ts'
import type { TableEntity } from './session.ts'
import styles from './Windows.module.css'

interface Props {
  entity: TableEntity
  onAction: (action: PlayerActionInput) => void
  onClose: () => void
}

type Option = Modification & { description?: string | object }

const OPTIONS = getWeaponModificationOptions(BASE_MODIFICATIONS) as Option[]

export default function Workshop({ entity, onAction, onClose }: Props) {
  const weapon = findEquippedWeapon(entity.equipment, ITEMS_BY_ID)?.weapon
  const currentId = weapon?.modifications?.[0]
  const current = (BASE_MODIFICATIONS as Modification[]).find(({ id }) => id === currentId)

  const canPay = getMoney(entity) >= MODIFICATION_PRICE

  const modify = (modificationId: string | null) => {
    playSound('turn_alert')
    onAction({ kind: 'modifyWeapon', modificationId })
  }

  return (
    <Modal isOpen onClose={onClose} title="Oficina de armas">
      <div className={styles.window}>
        <p className="text-muted">Cada arma pode ter uma modificação. Aplicar custa {MODIFICATION_PRICE} ₾, e você tem {getMoney(entity)} ₾.</p>
        {!weapon && <p>Equipe uma arma para poder modificá-la.</p>}
        {weapon && (
          <>
            <div className={styles.row}>
              <span className={styles.name}><strong>{getEntityName(weapon.name)}</strong><small>Dano {weapon.damage || 'não definido'}, {current ? getEntityName(current.name) : 'sem modificação'}</small></span>
              {current && <button type="button" className="btn btn-secondary btn-sm" onClick={() => modify(null)}>Remover</button>}
            </div>
            <ul className={styles.list}>
              {OPTIONS.map(({ id, name, description }) => (
                <li key={id}>
                  <span><strong>{getEntityName(name)}</strong><small>{getEntityName(description)}</small></span>
                  {id === currentId
                    ? <span className="text-muted">Em uso</span>
                    : <button type="button" className="btn btn-primary btn-sm" disabled={!canPay} onClick={() => modify(id)} aria-label={`${current ? 'Trocar por' : 'Aplicar'} ${getEntityName(name)}`}>{current ? 'Trocar' : 'Aplicar'}</button>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}
