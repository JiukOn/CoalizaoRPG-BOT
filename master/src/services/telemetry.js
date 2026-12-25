const OFFLINE_CODE = 'OFFLINE'

function post(path, body) {
  return fetch(`/api/engine/db/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
}

export function toDiceEntries(sessionCode, { author, diceType, raw, result, modifier }) {
  const sides = /d(\d+)/i.exec(diceType || '')?.[1] || '20'
  const rolls = Array.isArray(raw) && raw.length > 0 ? raw : [result]
  const bonus = Number(modifier) || 0
  return rolls
    .filter(value => Number.isInteger(value))
    .map(value => ({
      session_code: sessionCode || OFFLINE_CODE,
      author: author || 'Jogador',
      dice_type: `d${sides}`,
      result: value,
      bonus,
      total: value + bonus,
    }))
}

export function logDice(sessionCode, roll) {
  return Promise.all(toDiceEntries(sessionCode, roll).map(entry => post('log-dice', entry)))
}

export function logCombat(sessionCode, { round, attacker, target, attackType, attackRoll, hit, damage, details }) {
  return post('log-combat', {
    session_code: sessionCode || OFFLINE_CODE,
    round_number: round || 1,
    attacker,
    target,
    action_type: attackType,
    dice_result: attackRoll ?? null,
    damage_dealt: hit ? damage || 0 : 0,
    is_crit: attackRoll === 20,
    details,
  })
}
