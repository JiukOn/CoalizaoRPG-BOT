import { useState } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import { Panel } from '@shared/components/Panels.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getClassName } from '@shared/utils/catalogNames.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { getEffects } from '../../../rules/effects.ts'
import type { Item } from '../../../rules/equipment.ts'
import Sheet, { Section } from '../catalog/Sheet.tsx'
import type { CatalogRecord } from '../catalog/records.ts'
import EquipmentWear from '../EquipmentWear.tsx'
import StealthControls from '../StealthControls.tsx'
import type { TableBeing, UpdateBeing, WriteLog } from './being.ts'
import Effects from './Effects.tsx'
import styles from './Table.module.css'

export type Shown = CatalogRecord & Partial<TableBeing>

interface Props {
  entity: Shown | null
  beings: TableBeing[]
  onAddToTable: (entity: Shown) => void
  onUpdate: UpdateBeing
  onLog: WriteLog
}

const ITEMS_BY_ID = new Map((BASE_ITEMS as Item[]).map(item => [item.id ?? '', item]))

export default function SheetPanel({ entity, beings, onAddToTable, onUpdate, onLog }: Props) {
  const [isShowingEffects, setIsShowingEffects] = useState(false)
  const seated = entity ? beings.find(({ tableId }) => tableId === entity.tableId) ?? beings.find(({ id }) => id === entity.id) : undefined
  const shown = seated ? seated as unknown as Shown : entity
  const effectCount = seated ? getEffects(seated).length : 0
  const update = seated && ((changes: Partial<TableBeing>) => onUpdate(seated.tableId, changes))

  return (
    <Panel id="ficha" title={getI18nText(entity?.name) || 'Ficha'} icon="ficha" width={410}>
      {!shown && <p className="text-muted">Dê dois cliques em alguém do mapa para abrir a ficha.</p>}
      {shown && (
        <>
          <div className={styles.owner}>
            <EntityMark entity={shown} size={56} />
            <p>{[getClassName(shown.classId) || getI18nText(shown.type), shown.level && `Nível ${shown.level}`].filter(Boolean).join(', ')}</p>
            {seated
              ? <button type="button" className="btn btn-secondary btn-sm" aria-pressed={isShowingEffects} onClick={() => setIsShowingEffects(!isShowingEffects)}>{isShowingEffects ? 'Ver ficha' : `Efeitos${effectCount ? ` (${effectCount})` : ''}`}</button>
              : <button type="button" className="btn btn-primary btn-sm" onClick={() => onAddToTable(shown)}><Glyph name="marcador" size={14} /> Colocar na mesa</button>}
          </div>
          {seated && isShowingEffects
            ? <Effects key={seated.tableId} being={seated} onChange={(effects, message) => { onUpdate(seated.tableId, { effects }); onLog(message.replaceAll('*', '')) }} />
            : <Sheet key={shown.tableId ?? shown.id} entity={shown} onUpdate={update} />}
          {seated && !isShowingEffects && (
            <>
              <Section title="Furtividade" open={Boolean(seated.stealth?.active)}>
                <StealthControls key={seated.tableId} entity={seated} others={beings} onUpdate={onUpdate} onLog={onLog} />
              </Section>
              <EquipmentWear key={seated.tableId} entity={seated} others={beings} itemsById={ITEMS_BY_ID} onUpdate={onUpdate} onLog={onLog} />
            </>
          )}
        </>
      )}
    </Panel>
  )
}
