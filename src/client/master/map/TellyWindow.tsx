import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { MM_PER_INCH, readPpi, RULER_PX, zoomForMinis } from './calibration.ts'
import styles from './Map.module.css'

export interface TellySettings {
  zoom: number
  hidesHeroes: boolean
}

interface Props {
  gridSize: number
  onStart: (settings: TellySettings) => void
  onClose: () => void
}

const KEY = 'tv_regua_mm'
const USUAL_MM = 53
const BASES = [
  { mm: MM_PER_INCH, label: 'Comum, 25,4 mm' },
  { mm: 28, label: 'Heroica, 28 mm' },
  { mm: 30, label: '30 mm' },
  { mm: 50.8, label: 'Grande, 50,8 mm' },
]

export default function TellyWindow({ gridSize, onStart, onClose }: Props) {
  const [measured, setMeasured] = useState(() => localStorage.getItem(KEY) ?? String(USUAL_MM))
  const [base, setBase] = useState(MM_PER_INCH)
  const [hidesHeroes, setHidesHeroes] = useState(false)
  const millimeters = Number(measured)

  const start = () => {
    localStorage.setItem(KEY, measured)
    onStart({ zoom: zoomForMinis(base, gridSize, readPpi(millimeters)), hidesHeroes })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="TV e miniaturas">
      <form className={styles.form} onSubmit={event => { event.preventDefault(); start() }}>
        <p>Meça a barra abaixo com uma régua, na própria TV. Assim cada quadrado fica do tamanho da base da miniatura.</p>
        <div className={styles.ruler} style={{ width: RULER_PX }} />
        <div className={styles.fields}>
          <label><span className="input-label">Tamanho da barra (mm)</span><input className="input" type="number" min={1} step={0.5} value={measured} onChange={event => setMeasured(event.target.value)} /></label>
          <label>
            <span className="input-label">Base da miniatura</span>
            <select className="input select" value={base} onChange={event => setBase(Number(event.target.value))}>
              {BASES.map(({ mm, label }) => <option key={mm} value={mm}>{label}</option>)}
            </select>
          </label>
        </div>
        <label className={styles.check}><input type="checkbox" checked={hidesHeroes} onChange={event => setHidesHeroes(event.target.checked)} /> Esconder os heróis, porque as miniaturas ficam no lugar deles</label>
        <p className="text-muted">Nesse modo a tela não mostra marcadores secretos nem quem está sob a névoa.</p>
        <div className={styles.buttons}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!(millimeters > 0)}>Mostrar na TV</button>
        </div>
      </form>
    </Modal>
  )
}
