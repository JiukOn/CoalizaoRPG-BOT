import { masterHeaders } from '../connection/masterPassword.ts'
import type { AttackEntry, DiceEntry } from './tableLog.ts'

const CLOSED_TABLE = 'OFFLINE'

function post(path: string, entry: object) {
  fetch(`/api/engine/db/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...masterHeaders() },
    body: JSON.stringify(entry),
  }).catch(() => {})
}

export function sendDice(sessionCode: string, entries: DiceEntry[], bonus: number) {
  for (const { who, sides, value } of entries) {
    post('log-dice', { session_code: sessionCode || CLOSED_TABLE, author: who, dice_type: `d${sides}`, result: value, bonus, total: value + bonus })
  }
}

export function sendAttack(sessionCode: string, { who, target, round, damage, critical }: AttackEntry, extra: { kind?: string, roll?: number | null, details?: string }) {
  post('log-combat', {
    session_code: sessionCode || CLOSED_TABLE,
    round_number: round,
    attacker: who,
    target,
    action_type: extra.kind,
    dice_result: extra.roll ?? null,
    damage_dealt: damage,
    is_crit: critical,
    details: extra.details,
  })
}
