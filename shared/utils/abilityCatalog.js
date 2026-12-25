import { BASE_ABILITIES } from '@data/skills/index.js'
import { CLASS_DATA } from '@data/classes/index.js'
import { getI18nText } from './entityFormatting.js'
import { createSkills } from '../../src/rules/skills.ts'

export { getAbilityGroup } from '../../src/rules/skills.ts'

export const SKILLS = createSkills(BASE_ABILITIES)
export const { getAbility, getAbilityName, listAbilities } = SKILLS

const CLASSES = new Map(CLASS_DATA.map(item => [item.id, item]))

export const ABILITY_GROUPS = {
  legacy: { label: 'Legado', color: '#b98ba6' },
  active: { label: 'Ativa', color: '#e4573d' },
  passive: { label: 'Passiva', color: '#9bbf74' },
  myth: { label: 'Mito', color: '#dcb765' },
  single_use: { label: 'Uso Único', color: '#7cc2ab' },
  descent: { label: 'Descendência', color: '#d98a4e' },
}

export function getAbilityClassName(ability, lang = 'pt') {
  return getI18nText(CLASSES.get(ability?.legacy?.class_id)?.name, lang)
}

export function formatRequirements(ability, lang = 'pt') {
  const numeric = Object.entries(ability?.requirements || {}).map(([key, value]) => `${key} ${value}`)
  const special = getI18nText(ability?.special_requirement, lang)
  return [...numeric, special].filter(Boolean).join(', ')
}
