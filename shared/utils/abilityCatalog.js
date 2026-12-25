import { BASE_ABILITIES } from '@data/skills/index.js'
import { CLASS_DATA } from '@data/classes/index.js'
import { getI18nText } from './entityFormatting.js'

const ABILITIES = new Map(BASE_ABILITIES.map(ability => [ability.id, ability]))
const CLASSES = new Map(CLASS_DATA.map(item => [item.id, item]))

export const ABILITY_GROUPS = {
  legacy: { label: 'Legado', color: '#C084FC' },
  active: { label: 'Ativa', color: '#F87171' },
  passive: { label: 'Passiva', color: '#4ADE80' },
  myth: { label: 'Mito', color: '#FBBF24' },
  single_use: { label: 'Uso Único', color: '#60A5FA' },
  descent: { label: 'Descendência', color: '#FB923C' },
}

export function getAbilityGroup(ability) {
  if (ability?.legacy?.islegacy) return 'legacy'
  if (ability?.myth?.ismyth) return 'myth'
  if (ability?.succession?.issuccession) return 'descent'
  if (ability?.single_use) return 'single_use'
  return ability?.category || 'active'
}

export function getAbility(id) {
  return ABILITIES.get(id) || null
}

export function getAbilityName(id, lang = 'pt') {
  if (!id) return ''
  const ability = ABILITIES.get(id)
  if (ability) return getI18nText(ability.name, lang)
  const text = String(id).replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function getAbilityClassName(ability, lang = 'pt') {
  return getI18nText(CLASSES.get(ability?.legacy?.class_id)?.name, lang)
}

export function formatRequirements(ability, lang = 'pt') {
  const numeric = Object.entries(ability?.requirements || {}).map(([key, value]) => `${key} ${value}`)
  const special = getI18nText(ability?.special_requirement, lang)
  return [...numeric, special].filter(Boolean).join(', ')
}

export function listAbilities(abilities) {
  if (Array.isArray(abilities)) {
    return abilities.filter(Boolean).map(item => {
      const id = item.id || item
      const ability = getAbility(id)
      const custom = typeof item === 'object' ? item : {}
      return { ...ability, ...custom, id, name: custom.name || getAbilityName(id), group: getAbilityGroup(ability || custom) }
    })
  }
  if (!abilities || typeof abilities !== 'object') return []
  const slots = [
    ['legacy', [abilities.legacy]],
    ['active', Object.values(abilities.active || {})],
    ['passive', Object.values(abilities.passive || {})],
    ['myth', [abilities.myth]],
  ]
  return slots.flatMap(([slot, ids]) => ids.filter(Boolean).map(id => {
    const ability = getAbility(id)
    return { ...ability, id, name: ability?.name || getAbilityName(id), group: ability ? getAbilityGroup(ability) : slot }
  }))
}
