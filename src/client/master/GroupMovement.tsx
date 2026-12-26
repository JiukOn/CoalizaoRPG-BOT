import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getAttributeBonus } from '../../rules/attributes.ts'
import { rollDice } from '../../rules/dice.ts'
import { getEntityKind } from '../../rules/entity.ts'
import type { Entity } from '../../rules/entity.ts'
import { getTravelBonus, groupMovement } from '../../rules/movement.ts'
import styles from './Generators.module.css'

type TableEntity = Entity & { tableId: number; name: string | object | null }

interface Props {
  entities: TableEntity[]
  onClose: () => void
  onAnnounce: (message: string) => void
}

export default function GroupMovement({ entities, onClose, onAnnounce }: Props) {
  const [chosen, setChosen] = useState(() => entities.filter(entity => getEntityKind(entity) === 'hero').map(entity => entity.tableId))
  const [result, setResult] = useState('')
  const group = entities.filter(entity => chosen.includes(entity.tableId))

  function toggle(tableId: number) {
    setChosen(current => (current.includes(tableId) ? current.filter(id => id !== tableId) : [...current, tableId]))
  }

  function roll(kind: 'short' | 'long') {
    const d4 = rollDice(1, 4)[0]!
    const { meters, kilometers } = groupMovement(d4, group.map(entity => getAttributeBonus(entity, 'dex')), Math.max(0, ...group.map(getTravelBonus)))
    const message = `Movimento ${kind === 'short' ? 'curto' : 'longo'} do grupo: 1d4 = ${d4}, até ${kind === 'short' ? `${meters} m no turno` : `${kilometers} km no dia`}.`
    setResult(message)
    onAnnounce(`${message} ${group.map(entity => getEntityName(entity.name)).join(', ')}.`)
  }

  return (
    <Modal isOpen onClose={onClose} title="Movimento do grupo">
      <div className={styles.form}>
        <p className={styles.hint}>De 1 a 2, vale a menor DEX do grupo. De 3 a 4, vale a maior.</p>
        <fieldset className={styles.targets}>
          <legend>Quem vai junto</legend>
          {entities.length === 0 && <p>Coloque os personagens na mesa primeiro.</p>}
          {entities.map(entity => (
            <label key={entity.tableId}>
              <input type="checkbox" checked={chosen.includes(entity.tableId)} onChange={() => toggle(entity.tableId)} />
              <span>{getEntityName(entity.name)}</span>
              <small>DEX +{getAttributeBonus(entity, 'dex')}</small>
            </label>
          ))}
        </fieldset>
        {result && <p role="status">{result}</p>}
        <div className={styles.actions}>
          <button type="button" className="btn btn-secondary" disabled={group.length === 0} onClick={() => roll('short')}>Mover no turno</button>
          <button type="button" className="btn btn-primary" disabled={group.length === 0} onClick={() => roll('long')}>Viajar no dia</button>
        </div>
      </div>
    </Modal>
  )
}
