import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { generateUUID } from '@shared/utils/uuid.js'
import { classifyDie, describeFreeRoll, rollFree, type RollMode } from '../../../rules/freeRoll.ts'
import { playSound } from '../../sound.ts'
import { recordDice } from '../metrics/tableLog.ts'
import type { WriteLog } from './being.ts'
import { MASTER } from './messages.ts'
import styles from './Table.module.css'

interface Props {
  sessionCode: string
  onLog: WriteLog
}

interface RolledDie {
  id: string
  value: number
  label: string
  type: string
  isUsed: boolean
}

const MAX_DICE = 20
const HISTORY = 30
const SIDES: [4 | 20, string][] = [[20, 'D20, testes'], [4, 'D4, dano e efeitos']]
const MODES: [RollMode, string][] = [['disadvantage', 'Desvantagem'], ['normal', 'Normal'], ['advantage', 'Vantagem']]

export default function DicePanel({ sessionCode, onLog }: Props) {
  const [sides, setSides] = useState<4 | 20>(20)
  const [count, setCount] = useState(1)
  const [modifier, setModifier] = useState('0')
  const [mode, setMode] = useState<RollMode>('normal')
  const [dice, setDice] = useState<RolledDie[]>([])

  const roll = () => {
    const bonus = Math.trunc(Number(modifier)) || 0
    const rolled = rollFree({ count, sides, modifier: bonus, mode })
    const unused = [...rolled.raw]
    if (rolled.kept.length < rolled.raw.length) unused.splice(unused.indexOf(rolled.kept[0]!), 1)
    else unused.length = 0
    playSound('dice_roll')
    onLog(describeFreeRoll(MASTER, rolled).replaceAll('*', ''))
    recordDice(sessionCode, { author: MASTER, diceType: `d${sides}`, raw: rolled.kept, modifier: bonus })
    const show = (value: number, isUsed: boolean) => ({ id: generateUUID(), value, isUsed, ...classifyDie(sides, value) })
    setDice(current => [...rolled.kept.map(value => show(value, true)), ...unused.map(value => show(value, false)), ...current].slice(0, HISTORY))
  }

  return (
    <div className={styles.stack}>
      <div className="segmented">
        {SIDES.map(([value, label]) => <button key={value} type="button" className={sides === value ? 'is-on' : ''} aria-pressed={sides === value} onClick={() => setSides(value)}>{label}</button>)}
      </div>
      <div className={styles.fields}>
        <label className="dice-field">Quantidade<input className="input" type="number" min={1} max={MAX_DICE} value={count} onChange={event => setCount(Math.max(1, Math.min(MAX_DICE, Math.trunc(Number(event.target.value)) || 1)))} /></label>
        <label className="dice-field">Bônus<input className="input" type="number" value={modifier} onChange={event => setModifier(event.target.value)} /></label>
      </div>
      {sides === 20 && count === 1 && (
        <div className="segmented">
          {MODES.map(([id, label]) => <button key={id} type="button" className={mode === id ? 'is-on' : ''} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
        </div>
      )}
      <button type="button" className="btn btn-primary" onClick={roll}><Glyph name="d20" size={20} /> Rolar</button>
      {dice.length === 0 && <p className="text-muted">Nenhuma rolagem ainda.</p>}
      {dice.length > 0 && (
        <>
          <ul className={styles.dice}>
            {dice.map(({ id, value, label, type, isUsed }) => <li key={id} data-type={type} data-unused={!isUsed}><strong>{value}</strong>{label}</li>)}
          </ul>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDice([])}>Limpar rolagens</button>
        </>
      )}
    </div>
  )
}
