import { BASE_ABILITIES } from '@data/skills/index.ts'
import { CLASS_DATA } from '@data/classes/index.ts'
import { createSkills, type AbilityTraits } from '../rules/skills.ts'
import { getI18nText } from '../rules/text.ts'

const skills = createSkills(BASE_ABILITIES)

export const { getAbility, getAbilityName, listAbilities } = skills
export const ACTIVE_SKILLS = skills.all
export const getCastableSkills = skills.getCastable
export const getPassiveSkills = skills.getPassive
export const castSkill = skills.cast

export const ABILITY_GROUPS: Record<string, { label: string, color: string }> = {
  legacy: { label: 'Legado', color: '#b98ba6' },
  active: { label: 'Ativa', color: '#e4573d' },
  passive: { label: 'Passiva', color: '#9bbf74' },
  myth: { label: 'Mito', color: '#dcb765' },
  single_use: { label: 'Uso Único', color: '#7cc2ab' },
  descent: { label: 'Descendência', color: '#d98a4e' },
}

export function getAbilityClassName(ability: AbilityTraits | null | undefined): string {
  return getI18nText(CLASS_DATA.find(({ id }) => id === ability?.legacy?.class_id)?.name)
}

export function formatRequirements(ability: AbilityTraits | null | undefined): string {
  const numeric = Object.entries(ability?.requirements ?? {}).map(([key, value]) => `${key} ${value}`)
  return [...numeric, getI18nText(ability?.special_requirement)].filter(Boolean).join(', ')
}
