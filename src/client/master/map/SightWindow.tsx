import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { METERS_PER_SQUARE } from '../../../rules/pathfinding.ts'
import type { MapBeing } from './useMapTools.ts'
import styles from './Map.module.css'

type Sight = Required<Pick<MapBeing, 'visionRadius' | 'visionCone' | 'visionAngle'>>

interface Props {
  being: MapBeing
  onSave: (sight: Sight) => void
  onClose: () => void
}

const PRESETS = [
  { label: 'Sem visão', squares: 0 },
  { label: 'Curta', squares: 4 },
  { label: 'Normal', squares: 8 },
  { label: 'Aguçada', squares: 12 },
  { label: 'Longa', squares: 20 },
]
const FARTHEST = 30

const inMeters = (squares: number) => `${String(squares * METERS_PER_SQUARE).replace('.', ',')} m`

export default function SightWindow({ being, onSave, onClose }: Props) {
  const [radius, setRadius] = useState(being.visionRadius ?? 0)
  const [isCone, setIsCone] = useState(being.visionCone ?? false)
  const [angle, setAngle] = useState(being.visionAngle ?? 0)

  const save = () => {
    onSave({ visionRadius: radius || null, visionCone: radius > 0 && isCone, visionAngle: radius > 0 && isCone ? angle : 0 })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title={`Visão de ${getEntityName(being.name)}`}>
      <div className={styles.form}>
        <div className={styles.choices} role="group" aria-label="Alcance da visão">
          {PRESETS.map(({ label, squares }) => (
            <button key={squares} type="button" className={`rail-choice ${radius === squares ? 'is-on' : ''}`} aria-pressed={radius === squares} onClick={() => setRadius(squares)}><span>{label}{squares > 0 && <small>{inMeters(squares)}</small>}</span></button>
          ))}
        </div>
        <label>
          <span className="input-label">Raio em quadrados ({radius ? inMeters(radius) : 'sem visão'})</span>
          <input className="input" type="number" min={0} max={FARTHEST} value={radius} onChange={event => setRadius(Math.min(FARTHEST, Math.max(0, Math.round(Number(event.target.value)) || 0)))} />
        </label>
        <label className={styles.check}><input type="checkbox" checked={isCone} onChange={event => setIsCone(event.target.checked)} /> Enxerga mais longe para um lado (cone de 120°)</label>
        {isCone && (
          <label>
            <span className="input-label">Direção: {angle}° (0 é leste, 90 é sul)</span>
            <input type="range" min={0} max={359} value={angle} onChange={event => setAngle(Number(event.target.value))} style={{ width: '100%' }} />
          </label>
        )}
        <div className={styles.buttons}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={save}>Salvar</button>
        </div>
      </div>
    </Modal>
  )
}
