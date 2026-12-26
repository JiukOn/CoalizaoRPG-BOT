import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { ATTRIBUTES, getBonus, getFinalAttributes, getMaxEnr, getMaxHp, type Attribute } from '../../rules/attributes.ts'
import { applyLevelUp, getLevelPoints } from '../../rules/level.ts'
import type { TableEntity } from './session.ts'
import styles from './Windows.module.css'

export type Increases = Partial<Record<Attribute, number>>

interface Props {
  entity: TableEntity
  onApply: (increases: Increases) => void
  onClose: () => void
}

const signed = (value: number) => (value >= 0 ? `+${value}` : String(value))

export default function LevelUp({ entity, onApply, onClose }: Props) {
  const [increases, setIncreases] = useState<Increases>({})
  const level = entity.level || 1
  const remaining = getLevelPoints(level + 1) - Object.values(increases).reduce((sum, points) => sum + points, 0)
  const preview = applyLevelUp(entity, { attributeIncreases: increases })
  const attributes = getFinalAttributes(preview)
  const gains = [
    { label: 'Vida máxima', from: getMaxHp(entity), to: preview.maxHp },
    { label: 'Energia máxima', from: getMaxEnr(entity), to: preview.maxEnr },
  ]

  const change = (key: Attribute, step: number) => setIncreases(({ [key]: points = 0, ...others }) => (points + step > 0 ? { ...others, [key]: points + step } : others))

  return (
    <Modal isOpen onClose={onClose} title={`Subir para o nível ${level + 1}`}>
      <div className={styles.window}>
        <div className={styles.pair}>
          {gains.map(({ label, from, to }) => (
            <div key={label} className={styles.row}>
              <span className="text-muted">{label}</span>
              <strong>{to > from ? `${from} para ${to}` : to}</strong>
            </div>
          ))}
        </div>
        <p role="status">{remaining === 0 ? 'Todos os pontos foram distribuídos.' : `Distribua ${remaining} ${remaining === 1 ? 'ponto' : 'pontos'}.`}</p>
        <div className={styles.attributes}>
          {ATTRIBUTES.map(({ key, name, abbr }) => (
            <div key={key} data-raised={Boolean(increases[key])}>
              <small>{abbr}</small>
              <span><strong>{attributes[key]}</strong> ({signed(getBonus(attributes[key]))})</span>
              <div>
                <button type="button" className="btn btn-secondary btn-icon" disabled={!increases[key]} onClick={() => change(key, -1)} aria-label={`Tirar 1 de ${name}`}><Glyph name="min" size={14} /></button>
                <button type="button" className="btn btn-secondary btn-icon" disabled={remaining === 0} onClick={() => change(key, 1)} aria-label={`Somar 1 em ${name}`}><Glyph name="mais" size={14} /></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-primary" disabled={remaining > 0} onClick={() => { onApply(increases); onClose() }}>Subir de nível</button>
      </div>
    </Modal>
  )
}
