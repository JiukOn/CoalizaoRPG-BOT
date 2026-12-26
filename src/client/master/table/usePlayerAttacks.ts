import { useEffect, useEffectEvent } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import type { AttackType } from '../../../rules/combat.ts'
import { wearAttackerWeapon, wearDefenderGear } from '../../../rules/durability.ts'
import type { Item } from '../../../rules/equipment.ts'
import { spendProjectile } from '../../../rules/projectiles.ts'
import type { TableBeing, UpdateBeing, WriteLog } from './being.ts'

interface PlayerAttack {
  attackerId: string | number
  defenderId: string | number
  attackType: AttackType
  attackRoll: number
  hit: boolean
  selfDamage?: number
}

const ITEMS_BY_ID = new Map((BASE_ITEMS as Item[]).map(item => [item.id ?? '', item]))

export function usePlayerAttacks(beings: TableBeing[], onUpdate: UpdateBeing, onDamage: (tableId: number, amount: number) => void, onLog: WriteLog) {
  const settle = useEffectEvent((attack: PlayerAttack) => {
    const find = (wanted: string | number) => beings.find(({ tableId }) => String(tableId) === String(wanted))
    const [attacker, defender] = [find(attack.attackerId), find(attack.defenderId)]
    if (!attacker || !defender) return
    const take = (being: TableBeing, step: { changes: object, message: string } | null, separator: string) => {
      if (!step) return
      onUpdate(being.tableId, step.changes)
      onLog(`${getEntityName(being.name)}${separator}${step.message}`)
    }
    if (attack.selfDamage) onDamage(attacker.tableId, attack.selfDamage)
    if (attack.attackType === 'ranged') take(attacker, spendProjectile(attacker), ' ')
    take(attacker, wearAttackerWeapon(attacker, attack, ITEMS_BY_ID), ': ')
    take(defender, wearDefenderGear(defender, attack, ITEMS_BY_ID), ': ')
  })

  useEffect(() => {
    const listen = (event: Event) => {
      const attack = (event as CustomEvent).detail?.data
      if (attack?.attackRoll) settle(attack)
    }
    window.addEventListener('vtp:combat_event', listen)
    return () => window.removeEventListener('vtp:combat_event', listen)
  }, [])
}
