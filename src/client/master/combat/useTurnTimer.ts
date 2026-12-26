import { useEffect, useState } from 'react'
import { playSound } from '../../sound/effects.ts'

const LIMITS = [60, 90, 0, 30]
const WARNING_SECONDS = 10

export function useTurnTimer(turn: string | null) {
  const [limit, setLimit] = useState(LIMITS[0]!)
  const [left, setLeft] = useState(limit)
  const [timedTurn, setTimedTurn] = useState(turn)

  if (turn !== timedTurn) {
    setTimedTurn(turn)
    setLeft(limit)
  }

  const isRunning = turn !== null && limit > 0 && left > 0
  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(() => setLeft(seconds => Math.max(0, seconds - 1)), 1000)
    return () => clearInterval(timer)
  }, [isRunning, turn])

  useEffect(() => {
    if (turn !== null && limit > 0 && (left === WARNING_SECONDS || left === 0)) playSound('turn_alert')
  }, [turn, limit, left])

  const changeLimit = () => {
    const next = LIMITS[(LIMITS.indexOf(limit) + 1) % LIMITS.length]!
    setLimit(next)
    setLeft(next)
  }

  return { limit, left, isEnding: limit > 0 && left <= WARNING_SECONDS, changeLimit }
}
