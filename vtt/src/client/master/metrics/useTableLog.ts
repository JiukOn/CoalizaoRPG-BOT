import { useEffect, useRef } from 'react'
import { recordAttack, recordDice } from './tableLog.ts'

type RollMessage = { from?: string, data?: Parameters<typeof recordDice>[1] & { playerName?: string } }
type AttackMessage = { data?: Parameters<typeof recordAttack>[1] & { defender?: string, summary?: string } }

export function useTableLog(sessionCode: string, round: number) {
  const latestRound = useRef(round)
  useEffect(() => { latestRound.current = round }, [round])

  useEffect(() => {
    const onDice = (event: Event) => {
      const { data, from } = (event as CustomEvent<RollMessage>).detail
      if (data) recordDice(sessionCode, { ...data, author: from || data.author || data.playerName })
    }
    const onCombat = (event: Event) => {
      const { data } = (event as CustomEvent<AttackMessage>).detail
      if (data?.attackType) recordAttack(sessionCode, { ...data, round: latestRound.current, target: data.defender, details: data.summary })
    }
    window.addEventListener('vtp:dice_roll', onDice)
    window.addEventListener('vtp:combat_event', onCombat)
    return () => {
      window.removeEventListener('vtp:dice_roll', onDice)
      window.removeEventListener('vtp:combat_event', onCombat)
    }
  }, [sessionCode])
}
