import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getEntityKind } from '@rules/entity.ts'
import { effectName, getEffects } from '@rules/effects.ts'
import EffectManager from '../effects/EffectManager.jsx'

export default function ConditionManagerModal({ onClose, entities, onUpdateEntity, onAnnounce }) {
  const [tableId, setTableId] = useState(entities[0]?.tableId)
  const entity = entities.find(option => option.tableId === tableId)

  const update = (effects, message) => {
    onUpdateEntity(entity.tableId, { effects })
    if (getEntityKind(entity) === 'hero') onAnnounce(message)
  }

  return (
    <Modal isOpen onClose={onClose} title="Condições e doenças">
      <div style={{ display: 'grid', gap: 14, width: 'min(560px, 86vw)' }}>
        {entity ? (
          <>
            <label>
              <span className="input-label">Quem recebe</span>
              <select className="input select" value={tableId} onChange={event => setTableId(Number(event.target.value))}>
                {entities.map(option => <option key={option.tableId} value={option.tableId}>{getEntityName(option.name)}</option>)}
              </select>
            </label>
            <EffectManager
              activeEffects={getEffects(entity)}
              onApplyEffect={effect => update([...getEffects(entity), effect], `**${getEntityName(entity.name)}** recebeu **${effectName(effect)}**.`)}
              onRemoveEffect={index => update(getEffects(entity).filter((_, i) => i !== index), `**${getEntityName(entity.name)}** se livrou de **${effectName(getEffects(entity)[index])}**.`)}
              onMomentTest={(effects, message) => update(effects, `**${getEntityName(entity.name)}**: ${message}`)}
              entity={entity}
            />
          </>
        ) : <p>Coloque alguém na mesa para aplicar um efeito.</p>}
      </div>
    </Modal>
  )
}
