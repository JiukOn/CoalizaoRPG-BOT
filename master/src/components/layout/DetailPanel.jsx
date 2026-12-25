import { useState } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import EquipmentWear from '@client/master/EquipmentWear.tsx'
import Sheet, { Section } from '@client/master/catalog/Sheet.tsx'
import StealthControls from '@client/master/StealthControls.tsx'
import { Panel } from '@shared/components/Panels.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getClassName } from '@shared/utils/catalogNames.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import EffectManager from '../effects/EffectManager.jsx'

const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

export default function DetailPanel({ entity, onAddToTable, tableEntities = [], onUpdateTableEntity, onLog }) {
  const [showEffects, setShowEffects] = useState(false)
  const onTable = entity && (tableEntities.find(e => e.tableId === entity.tableId) ?? tableEntities.find(e => e.id === entity.id))
  const shown = onTable || entity
  const effects = shown?.effects || []

  const update = (changes) => onUpdateTableEntity(onTable.tableId, changes)

  const applyEffect = (effect) => {
    if (!effects.some(e => e.id === effect.id)) update({ effects: [...effects, effect] })
  }

  const applyMomentTest = (next, message) => {
    update({ effects: next })
    onLog(`${getI18nText(onTable.name)}: ${message}`)
  }

  return (
    <Panel id="ficha" title={getI18nText(entity?.name) || 'Ficha'} icon="ficha" width={410}>
      {!shown && <p className="text-muted">Dê dois cliques em alguém do mapa para abrir a ficha.</p>}
      {shown && (
        <>
          <div className="flex items-center gap-md" style={{ marginBottom: 14 }}>
            <EntityMark entity={shown} size={56} />
            <p style={{ flex: 1 }}>
              {[getClassName(shown.classId) || getI18nText(shown.type), shown.level && `Nível ${shown.level}`].filter(Boolean).join(', ')}
            </p>
            {onTable ? (
              <button className="btn btn-secondary btn-sm" aria-pressed={showEffects} onClick={() => setShowEffects(!showEffects)}>
                {showEffects ? 'Ver ficha' : `Efeitos${effects.length ? ` (${effects.length})` : ''}`}
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => onAddToTable(shown)}>
                <Glyph name="marcador" size={14} /> Colocar na mesa
              </button>
            )}
          </div>
          {onTable && showEffects
            ? <EffectManager entity={shown} onMomentTest={applyMomentTest} activeEffects={effects} onApplyEffect={applyEffect} onRemoveEffect={index => update({ effects: effects.filter((_, i) => i !== index) })} />
            : <Sheet key={shown.tableId ?? shown.id} entity={shown} onUpdate={onTable ? update : undefined} />}
          {onTable && !showEffects && (
            <>
              <Section title="Furtividade" open={Boolean(onTable.stealth?.active)}>
                <StealthControls key={onTable.tableId} entity={onTable} others={tableEntities} onUpdate={onUpdateTableEntity} onLog={onLog} />
              </Section>
              <EquipmentWear key={onTable.tableId} entity={onTable} others={tableEntities} itemsById={ITEMS_BY_ID} onUpdate={onUpdateTableEntity} onLog={onLog} />
            </>
          )}
        </>
      )}
    </Panel>
  )
}
