import { useEffect, useRef, useState } from 'react'
import { readLuck } from './diceLuck.ts'
import styles from './Dice.module.css'

export interface Throw {
  diceType?: string
  result: number
  raw?: number[]
}

const LAND_MS = 585
const FINISH_MS = 1500
const LUCK_WORDS = { critical: 'crítico!', disaster: 'desastre!' }

export default function DiceThrow({ dice, onFinish }: { dice: Throw, onFinish: () => void }) {
  const [landed, setLanded] = useState<Throw | null>(null)
  const { diceType = '1d20', result, raw = [] } = dice
  const hasLanded = landed === dice
  const luck = readLuck(diceType, raw[0] ?? result)
  const finishRef = useRef(onFinish)

  useEffect(() => { finishRef.current = onFinish }, [onFinish])

  useEffect(() => {
    const land = setTimeout(() => setLanded(dice), LAND_MS)
    const finish = setTimeout(() => finishRef.current(), FINISH_MS)
    return () => {
      clearTimeout(land)
      clearTimeout(finish)
    }
  }, [dice])

  return (
    <div className={styles.throw} data-landed={hasLanded} data-luck={luck ?? 'neutral'}>
      <span className={styles.die}>{hasLanded ? result : raw[0] ?? '?'}</span>
      {hasLanded && <span className={styles.outcome}>{diceType.toUpperCase()} deu {result} {luck && LUCK_WORDS[luck]}</span>}
    </div>
  )
}
