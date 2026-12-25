import { useState } from 'react'
import { BASE_AURAS } from '@data/auras/index.js'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName, getI18nText } from '@shared/utils/entityFormatting.js'
import { AURA_TURNS, activateAura, auraRange } from '../../rules/auras.ts'
import type { AuraTrigger } from '../../rules/auras.ts'
import styles from './Generators.module.css'

interface AuraRecord {
  id: string
  name: object
  description: object
  effect: object
  resistance: object
  icon: string
  color: string
}

interface Effect {
  id: string
  [key: string]: unknown
}

interface TableEntity {
  tableId: number
  name: string | object | null
  level?: number
  xp?: number
  aura?: string
  auraId?: string
  effects?: Effect[]
}

interface Props {
  entities: TableEntity[]
  onClose: () => void
  onUpdateEntity: (tableId: number, changes: Partial<TableEntity>) => void
  onAnnounce: (message: string) => void
}

const AURAS = BASE_AURAS as AuraRecord[]

function auraOf(entity: TableEntity | undefined): string {
  const id = entity?.aura || entity?.auraId
  return AURAS.find(aura => aura.id === id)?.id ?? AURAS[0]!.id
}

export default function AuraActivation({ entities, onClose, onUpdateEntity, onAnnounce }: Props) {
  const [tableId, setTableId] = useState(entities[0]?.tableId)
  const entity = entities.find(option => option.tableId === tableId)
  const [auraId, setAuraId] = useState(() => auraOf(entity))
  const aura = AURAS.find(option => option.id === auraId) ?? AURAS[0]!

  if (!entity) {
    return (
      <Modal isOpen onClose={onClose} title="Auras">
        <p>Coloque um personagem na mesa para ativar a aura dele.</p>
      </Modal>
    )
  }

  const range = auraRange(Number(entity.level) || 1)
  const resistance = getI18nText(aura.resistance)

  function chooseEntity(id: number) {
    setTableId(id)
    setAuraId(auraOf(entities.find(option => option.tableId === id)))
  }

  function activate(target: TableEntity, trigger: AuraTrigger) {
    const { xp, note } = activateAura(trigger, Number(target.xp) || 0)
    const effect = {
      id: `aura_${aura.id}`,
      name: `Aura: ${getI18nText(aura.name)}`,
      icon: aura.icon,
      color: aura.color,
      turnsRemaining: AURA_TURNS,
    }
    const others = (target.effects ?? []).filter(current => current.id !== effect.id)
    onUpdateEntity(target.tableId, { xp, effects: [...others, effect] })
    onAnnounce([
      `**${getEntityName(target.name)}** ativou a aura **${getI18nText(aura.name)}** (${range} m, ${AURA_TURNS} turnos). ${note}`,
      getI18nText(aura.effect),
      resistance && `Para resistir: ${resistance}`,
    ].filter(Boolean).join('\n'))
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Auras">
      <div className={styles.form}>
        <div className={styles.fields}>
          <label>
            <span className="input-label">Quem ativa</span>
            <select className="input select" value={entity.tableId} onChange={event => chooseEntity(Number(event.target.value))}>
              {entities.map(option => <option key={option.tableId} value={option.tableId}>{getEntityName(option.name)}</option>)}
            </select>
          </label>
          <label>
            <span className="input-label">Aura</span>
            <select className="input select" value={aura.id} onChange={event => setAuraId(event.target.value)}>
              {AURAS.map(option => <option key={option.id} value={option.id}>{getI18nText(option.name)}</option>)}
            </select>
          </label>
        </div>
        <section className={styles.sheet}>
          <p className="flex items-center gap-sm"><Glyph name={aura.icon} size={22} color={aura.color} style={undefined} /> {getI18nText(aura.description)}</p>
          <p>{getI18nText(aura.effect)}</p>
          {resistance && <p>Para resistir: {resistance}</p>}
          <p className={styles.hint}>Alcance de {range} m por {AURA_TURNS} turnos. Atinge aliados e inimigos.</p>
        </section>
        <div className={styles.actions}>
          <button type="button" className="btn btn-secondary" onClick={() => activate(entity, 'involuntary')}>Ativação involuntária</button>
          <button type="button" className="btn btn-primary" onClick={() => activate(entity, 'voluntary')}>Ativar por 1d4 de XP</button>
        </div>
      </div>
    </Modal>
  )
}
