import { useState } from 'react'
import type { RollCard } from '../../protocol/playerActions.ts'
import { Glyph } from './Glyph.tsx'
import Portrait from './Portrait.tsx'
import styles from './Dice.module.css'

interface Props {
  roll: RollCard
  time: string
  onDamage: (targetId: string | number | undefined, amount: number, targetName?: string) => void
}

const signed = (value: number) => (value > 0 ? `+ ${value}` : `- ${Math.abs(value)}`)

export default function RollResult({ roll, time, onDamage }: Props) {
  const [isApplied, setIsApplied] = useState(false)
  const { rollerName, diceType, result, raw, modifier, classification, targetName, targetId, note } = roll

  return (
    <article className={styles.roll} data-luck={classification?.type ?? 'neutral'}>
      <span className={styles.roller}><Portrait name={rollerName} /></span>
      <div className={styles.details}>
        <p><strong>{rollerName}</strong> {diceType} <time>{time}</time></p>
        {raw.length > 0 && <p>Dado: <b>{raw.join(', ')}</b>{modifier !== 0 && ` ${signed(modifier)}`}</p>}
        {note && <p>{note}</p>}
      </div>
      <p className={styles.total}><b>{result}</b>{classification?.label && <small>{classification.label}</small>}</p>
      {targetName && (
        <div className={styles.target}>
          <span>Alvo: <strong>{targetName}</strong></span>
          <button type="button" className="btn btn-danger btn-sm" disabled={isApplied} onClick={() => { onDamage(targetId, result, targetName); setIsApplied(true) }}>
            <Glyph name="sangue" size={14} /> {isApplied ? 'Dano aplicado' : `Aplicar ${result} de dano`}
          </button>
        </div>
      )}
    </article>
  )
}
