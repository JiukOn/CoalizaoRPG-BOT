import { useEffect, useMemo } from 'react'
import { useLocalStorage } from '../../useLocalStorage.ts'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import { endBattle, joinBattle, keepPresent, leaveBattle, NO_BATTLE, passTurn, startBattle, type Battle, type BattleStep } from './battle.ts'

export interface BattleControls {
  battle: Battle
  late: TableBeing[]
  start: () => void
  next: () => void
  end: () => void
  join: () => void
  enter: (being: TableBeing) => void
  leave: (tableId: number) => void
}

export function useBattle(beings: TableBeing[], onUpdate: UpdateBeing, onLog: WriteLog, onTurn: (tableId: number) => void): BattleControls {
  const [stored, setStored] = useLocalStorage<Battle>('vtp_battle', NO_BATTLE)
  const battle = useMemo(() => keepPresent(stored, beings), [stored, beings])
  const late = battle.order.length > 0 ? beings.filter(({ tableId }) => !battle.order.some(({ id }) => id === tableId)) : []

  useEffect(() => {
    if (battle !== stored) setStored(battle)
  }, [battle, stored, setStored])

  const take = ({ battle: next, updates, messages }: BattleStep) => {
    setStored(next)
    updates.forEach(({ id, changes }) => onUpdate(id, changes))
    messages.forEach(onLog)
    const current = next.order[next.currentIndex]
    if (current) onTurn(current.id)
  }

  return {
    battle,
    late,
    start: () => take(startBattle(beings)),
    next: () => { if (battle.order.length > 0) take(passTurn(battle, beings)) },
    end: () => take(endBattle(beings)),
    join: () => take(joinBattle(battle, late)),
    enter: being => take(joinBattle(battle, [being])),
    leave: tableId => take(leaveBattle(battle, tableId, beings)),
  }
}
