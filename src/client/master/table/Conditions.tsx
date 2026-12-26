import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getEntityKind } from '../../../rules/entity.ts'
import type { TableBeing, UpdateBeing } from './being.ts'
import Effects from './Effects.tsx'
import Marks from './Marks.tsx'
import styles from './Table.module.css'

interface Props {
  beings: TableBeing[]
  firstId?: number
  onUpdate: UpdateBeing
  onAnnounce: (message: string) => void
  onClose: () => void
}

export default function Conditions({ beings, firstId, onUpdate, onAnnounce, onClose }: Props) {
  const [chosenId, setChosenId] = useState(firstId ?? beings[0]?.tableId)
  const being = beings.find(({ tableId }) => tableId === chosenId) ?? beings[0]

  return (
    <Modal isOpen onClose={onClose} title="Condições e doenças">
      <div className={styles.stack} style={{ width: 'min(560px, 86vw)' }}>
        {!being && <p>Coloque alguém na mesa para aplicar um efeito.</p>}
        {being && (
          <>
            <label>
              <span className="input-label">Quem recebe</span>
              <select className="input select" value={being.tableId} onChange={event => setChosenId(Number(event.target.value))}>
                {beings.map(({ tableId, name }) => <option key={tableId} value={tableId}>{getEntityName(name)}</option>)}
              </select>
            </label>
            <Marks marked={being.conditions ?? []} onChange={conditions => onUpdate(being.tableId, { conditions })} />
            <Effects
              being={being}
              onChange={(effects, message) => {
                onUpdate(being.tableId, { effects })
                if (getEntityKind(being) === 'hero') onAnnounce(message)
              }}
            />
          </>
        )}
      </div>
    </Modal>
  )
}
