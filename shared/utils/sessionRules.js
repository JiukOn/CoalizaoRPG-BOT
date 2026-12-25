import { getEntityKind } from './entityKind.js'
import { toInventoryList } from './tableEntity.js'
import { resolveMeleeAttack, resolveRangedAttack, resolveMagicAttack } from './combatUtils.js'
import { rollDice } from './diceRoller.js'

const PUBLIC_FIELDS = [
  'id', 'tableId', 'entityType', 'type', 'size',
  'avatar', 'tokenImage', 'imagePath', 'color',
  'mapX', 'mapY', 'elevation', 'mountId', 'riderIds',
  'conditions', 'auras', 'stealth',
  'lightRadius', 'lightColor',
  'initiative', 'initiativeRoll', 'initiativeBonus', 'initiativeTotal',
]

const PUBLIC_HERO_FIELDS = ['hp', 'maxHp', 'level', 'classId']

const PLAYER_EDITABLE_FIELDS = new Set([
  'mapX', 'mapY', 'hp', 'maxHp', 'enr', 'maxEnr', 'xp', 'level', 'attributes',
  'equipment', 'inventory', 'credits', 'money', 'ac',
  'conditions', 'effects', 'stealth', 'heroicPoints',
])

const ATTACK_LABELS = { melee: 'Corpo a Corpo', ranged: 'Distância', magic: 'Mágico' }

export function getEntityName(entity) {
  const name = entity?.name
  if (typeof name === 'string') return name
  return name?.['pt-br'] || name?.['en-us'] || ''
}

function getFullName(entity) {
  return `${getEntityName(entity)} ${entity?.surname || ''}`.trim()
}

function sameText(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
}

function pick(source, fields) {
  const out = {}
  for (const field of fields) {
    if (source[field] !== undefined) out[field] = source[field]
  }
  return out
}

export function findHero(roster, gameState, { characterId, playerName }) {
  const heroes = roster?.length
    ? roster
    : Object.values(gameState?.entityMap || {}).filter(e => getEntityKind(e) === 'hero')
  if (characterId != null && characterId !== '') {
    return heroes.find(h => String(h.id) === String(characterId)) || null
  }
  return heroes.find(h => sameText(getEntityName(h), playerName) || sameText(getFullName(h), playerName)) || null
}

export function checkHeroPassword(hero, password) {
  const expected = String(hero?.password || '').trim()
  return !expected || expected === String(password || '').trim()
}

export function ownsEntity(characterId, entity) {
  if (characterId == null || entity?.id == null) return false
  return String(entity.id) === String(characterId) && getEntityKind(entity) === 'hero'
}

export function findEntityKey(gameState, id) {
  const entityMap = gameState?.entityMap
  if (!entityMap || id == null) return null
  if (Object.hasOwn(entityMap, id)) return String(id)
  return Object.keys(entityMap).find(key => {
    const entity = entityMap[key]
    return String(entity?.tableId) === String(id) || String(entity?.id) === String(id)
  }) ?? null
}

export function viewEntity(entity, characterId) {
  if (!entity || typeof entity !== 'object') return entity
  if (ownsEntity(characterId, entity)) {
    const own = { ...entity, name: getEntityName(entity), inventory: toInventoryList(entity.inventory) }
    delete own.password
    return own
  }
  const isHero = getEntityKind(entity) === 'hero'
  return {
    ...pick(entity, isHero ? [...PUBLIC_FIELDS, ...PUBLIC_HERO_FIELDS] : PUBLIC_FIELDS),
    name: getEntityName(entity),
    ...(entity.surname ? { surname: entity.surname } : {}),
  }
}

export function viewGameState(gameState, characterId) {
  if (!gameState) return null
  const entityMap = {}
  for (const [key, entity] of Object.entries(gameState.entityMap || {})) {
    entityMap[key] = viewEntity(entity, characterId)
  }
  return {
    order: (gameState.order || []).map(e => viewEntity(e, characterId)),
    round: gameState.round || 1,
    currentIndex: gameState.currentIndex || 0,
    entityMap,
  }
}

export function viewTurnChange(data, characterId) {
  if (!data?.order) return data
  return { ...data, order: data.order.map(e => viewEntity(e, characterId)) }
}

export function viewMapState(mapState) {
  if (!mapState) return null
  return { ...mapState, markers: (mapState.markers || []).filter(m => m.revealed === true) }
}

export function viewEntityChanges(entity, changes, characterId) {
  const view = viewEntity(entity, characterId)
  const visible = {}
  for (const key of Object.keys(changes || {})) {
    if (Object.hasOwn(view, key)) visible[key] = view[key]
  }
  return visible
}

export function applyEntityChanges(gameState, id, changes) {
  const key = findEntityKey(gameState, id)
  if (key == null) return null
  const entity = { ...gameState.entityMap[key], ...changes }
  gameState.entityMap[key] = entity
  return { key, entity }
}

export function filterPlayerChanges(changes) {
  return Object.fromEntries(
    Object.entries(changes || {}).filter(([key]) => PLAYER_EDITABLE_FIELDS.has(key))
  )
}

function getAttribute(entity, key) {
  return parseInt(entity?.attributes?.[key] ?? entity?.[key] ?? 0, 10) || 0
}

export function resolvePlayerAttack({ gameState, characterId, playerName, targetId, attackType }) {
  const entities = Object.values(gameState?.entityMap || {})
  const attacker = entities.find(e => ownsEntity(characterId, e))
  const target = gameState?.entityMap?.[findEntityKey(gameState, targetId)]
  if (!attacker || !target) return null

  const attr = key => getAttribute(attacker, key)
  const defense = key => getAttribute(target, key)
  let outcome
  if (attackType === 'ranged') outcome = resolveRangedAttack(attr('pre'), defense('dex'))
  else if (attackType === 'magic') outcome = resolveMagicAttack(attr('pre'), attr('enr'), defense('res'))
  else outcome = resolveMeleeAttack(attr('frc'), defense('frc'))

  const typeLabel = ATTACK_LABELS[attackType] || ATTACK_LABELS.melee
  const defender = getEntityName(target)
  const damage = outcome.hit ? rollDice(1, 4)[0] : 0
  const totals = outcome.formed === false
    ? `formação ${outcome.formationTotal} < 12`
    : `${outcome.attackTotal} vs ${outcome.defendTotal}`
  const summary = outcome.hit
    ? `${playerName} acertou ${defender} [${typeLabel}]: ${totals}, dano ${damage}`
    : `${playerName} errou ${defender} [${typeLabel}]: ${totals}`

  return {
    summary,
    attacker: playerName,
    defender,
    attackType: ATTACK_LABELS[attackType] ? attackType : 'melee',
    typeLabel,
    hit: outcome.hit,
    formed: outcome.formed,
    formationTotal: outcome.formationTotal,
    attackRoll: outcome.attackRoll,
    attackTotal: outcome.attackTotal,
    defendTotal: outcome.defendTotal,
    damage,
  }
}

export function applyPlayerDamage({ gameState, playerName, targetId, amount }) {
  const key = findEntityKey(gameState, targetId)
  const target = gameState?.entityMap?.[key]
  if (!target) return null
  const current = Number(target.hp ?? target.vitMax ?? target.attributes?.vit ?? target.vit ?? 0) || 0
  const hp = Math.max(0, current - amount)
  applyEntityChanges(gameState, key, { hp })
  return { key, changes: { hp }, text: `${playerName} causou ${amount} de dano a ${getEntityName(target)}` }
}
