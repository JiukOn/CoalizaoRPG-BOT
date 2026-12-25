import { getEntityKind } from '../../src/rules/entity.ts'
import { toInventoryList } from './tableEntity.js'
import { resolveAttack } from '../../src/rules/combat.ts'
import { getCurrentHp } from '../../src/rules/attributes.ts'
import { computeSight, isTokenVisible, litCellsOnMap } from '../../src/rules/vision.ts'
import { canAct, canMove } from '../../src/rules/effects.ts'
import { isOutOfProjectiles } from '../../src/rules/projectiles.ts'
import { isHidden } from '../../src/rules/stealth.ts'
import { clearNearDeathOnHeal, isUnconscious } from '../../src/rules/nearDeath.ts'

const PUBLIC_FIELDS = [
  'id', 'tableId', 'entityType', 'type', 'size',
  'avatar', 'tokenImage', 'imagePath', 'color',
  'mapX', 'mapY', 'elevation', 'mountId', 'riderIds',
  'conditions', 'auras', 'stealth',
  'lightRadius', 'lightColor',
  'initiative', 'initiativeRoll', 'initiativeBonus', 'initiativeTotal',
]

const PUBLIC_HERO_FIELDS = ['hp', 'maxHp', 'level', 'classId', 'nearDeath']

const PLAYER_EDITABLE_FIELDS = new Set([
  'mapX', 'mapY', 'hp', 'maxHp', 'enr', 'maxEnr', 'xp', 'level', 'attributes',
  'equipment', 'weaponDamage', 'weaponModifications', 'inventory', 'credits', 'money',
  'conditions', 'effects', 'tempModifiers',
  'projectile', 'abilityUses',
])

const SPENDABLE_POINTS = new Set(['stylePoint', 'creativityPoint'])

const canPlayerSet = (key, value) => PLAYER_EDITABLE_FIELDS.has(key)
  || (SPENDABLE_POINTS.has(key) && value === false)
  || (key === 'stealth' && value?.active === false)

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

const HIDDEN_NAME = 'Oculto'

export function visibleKeysFor(gameState, mapState, characterId) {
  const entries = Object.entries(gameState?.entityMap || {})
    .filter(([, entity]) => getEntityKind(entity) === 'hero' || !isHidden(entity))
  if (!mapState?.fogEnabled) return new Set(entries.map(([key]) => key))
  const entities = entries.map(([, entity]) => entity)
  const hero = entities.find(entity => ownsEntity(characterId, entity))
  const sight = computeSight(hero, mapState, litCellsOnMap(mapState, entities))
  const revealed = new Set(mapState.revealedCells || [])
  return new Set(entries
    .filter(([, entity]) => getEntityKind(entity) === 'hero' || isTokenVisible(entity, mapState, sight, revealed))
    .map(([key]) => key))
}

function viewOrder(order, characterId, gameState, visible) {
  return order.map((entry, index) => {
    const key = findEntityKey(gameState, entry.tableId ?? entry.id)
    if (key != null && !visible.has(key)) return { id: `oculto-${index}`, name: HIDDEN_NAME }
    return viewEntity(entry, characterId)
  })
}

export function viewGameState(gameState, characterId, visible = visibleKeysFor(gameState, null, characterId)) {
  if (!gameState) return null
  const entityMap = {}
  for (const [key, entity] of Object.entries(gameState.entityMap || {})) {
    if (visible.has(key)) entityMap[key] = viewEntity(entity, characterId)
  }
  return {
    order: viewOrder(gameState.order || [], characterId, gameState, visible),
    round: gameState.round || 1,
    currentIndex: gameState.currentIndex || 0,
    entityMap,
  }
}

export function viewTurnChange(data, characterId, gameState, visible) {
  if (!data?.order) return data
  const order = viewOrder(data.order, characterId, gameState, visible)
  const current = order[data.currentIndex ?? 0]
  return { ...data, order, currentEntityName: current ? getEntityName(current) : '' }
}

function onlyRevealed(markers) {
  return (markers || []).filter(marker => marker.revealed === true)
}

export function viewMapState(mapState) {
  if (!mapState) return null
  return { ...mapState, markers: onlyRevealed(mapState.markers) }
}

export function viewMapPatch(patch) {
  if (!('markers' in patch.fields)) return patch
  return { ...patch, fields: { ...patch.fields, markers: onlyRevealed(patch.fields.markers) } }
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
  const entity = { ...gameState.entityMap[key], ...clearNearDeathOnHeal(changes) }
  gameState.entityMap[key] = entity
  return { key, entity }
}

export function filterPlayerChanges(changes, entity) {
  const immobile = isUnconscious(entity) || !canMove(entity)
  return Object.fromEntries(
    Object.entries(changes || {}).filter(([key, value]) =>
      canPlayerSet(key, value) && !(immobile && (key === 'mapX' || key === 'mapY')))
  )
}

export function resolvePlayerAttack({ gameState, characterId, playerName, targetId, attackType }) {
  const entities = Object.values(gameState?.entityMap || {})
  const attacker = entities.find(e => ownsEntity(characterId, e))
  const target = gameState?.entityMap?.[findEntityKey(gameState, targetId)]
  if (!attacker || !target || isUnconscious(attacker) || !canAct(attacker)) return null
  if (attackType === 'ranged' && isOutOfProjectiles(attacker)) return null

  const outcome = resolveAttack({ attacker, defender: target, attackType })
  const defender = getEntityName(target)
  const totals = `${outcome.attackTotal} vs Defesa ${outcome.defense}`
  const summary = outcome.hit
    ? `${playerName} acertou ${defender} [${outcome.typeLabel}]: ${totals}, ${outcome.damage}`
    : `${playerName} errou ${defender} [${outcome.typeLabel}]: ${totals}`

  return { ...outcome, summary, attacker: playerName, defender, attackerId: attacker.tableId ?? attacker.id, defenderId: target.tableId ?? target.id }
}

export function applyPlayerDamage({ gameState, characterId, playerName, targetId, amount }) {
  const key = findEntityKey(gameState, targetId)
  const target = gameState?.entityMap?.[key]
  if (!target) return null
  const attacker = Object.values(gameState.entityMap).find(e => ownsEntity(characterId, e))
  if (isUnconscious(attacker) || !canAct(attacker)) return null
  const hp = Math.max(0, getCurrentHp(target) - amount)
  applyEntityChanges(gameState, key, { hp })
  return { key, changes: { hp }, text: `${playerName} causou ${amount} de dano a ${getEntityName(target)}` }
}
