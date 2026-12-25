import { getI18nText } from '../../shared/utils/entityFormatting.js'
import { getAbilityUse, registerUse } from './abilityUses.ts'
import { canAct, getAuraEnergyCost, getEffects } from './effects.ts'
import type { Entity } from './entity.ts'

interface AbilityTraits {
  [key: string]: unknown
  category?: string
  single_use?: boolean
  legacy?: { islegacy?: boolean; class_id?: string }
  myth?: { ismyth?: boolean }
  succession?: { issuccession?: boolean }
}

export interface Ability extends AbilityTraits {
  id: string
  name?: unknown
  description?: unknown
  group?: string
  cost?: string
  turns_duration?: number
  turns_cooldown?: number
  [key: string]: unknown
}

export interface Skill {
  id: string
  name: string
  icon: string
  category: string
  enrCost: number
  otherCost: string
  turnsDuration: number
  turnsCooldown: number
  singleUse: boolean
  desc: string
}

type Caster = Entity & { name?: unknown; enr?: number; abilities?: unknown }
type SkillChanges = Pick<Caster, 'enr' | 'effects' | 'abilityUses'>
type MaybeCaster = Caster | null | undefined

const GROUP_ICONS: Record<string, string> = { legacy: 'magia', active: 'raio', myth: 'estrela', single_use: 'pergaminho', descent: 'coroa' }

const textOf = (value: unknown, language = 'pt'): string => getI18nText(value, language)

export function getAbilityGroup(ability: AbilityTraits | null | undefined): string {
  if (ability?.legacy?.islegacy) return 'legacy'
  if (ability?.myth?.ismyth) return 'myth'
  if (ability?.succession?.issuccession) return 'descent'
  if (ability?.single_use) return 'single_use'
  return ability?.category || 'active'
}

function toSkill(ability: Ability): Skill {
  const category = ability.group || getAbilityGroup(ability)
  const energy = /^(\d+) ENR$/.exec(ability.cost || '')
  return {
    id: ability.id,
    name: textOf(ability.name),
    icon: GROUP_ICONS[category] || 'raio',
    category,
    enrCost: energy ? Number(energy[1]) : 0,
    otherCost: energy ? '' : ability.cost || '',
    turnsDuration: ability.turns_duration || 0,
    turnsCooldown: ability.turns_cooldown || 0,
    singleUse: Boolean(ability.single_use),
    desc: textOf(ability.description),
  }
}

export function getEnergyCost(entity: MaybeCaster, skill: Skill): number {
  return skill.enrCost > 0 ? skill.enrCost + getAuraEnergyCost(entity) : 0
}

const isPassive = (ability: Ability) => (ability.category || ability.group) === 'passive'

export function createSkills(records: Ability[]) {
  const abilities = new Map(records.map(ability => [ability.id, ability]))
  const all: Record<string, Skill> = Object.fromEntries(
    records.filter(ability => ability.category === 'active').map(ability => [ability.id, toSkill(ability)]),
  )

  const getAbility = (id: string) => abilities.get(id) || null

  const getAbilityName = (id: string, language = 'pt'): string => {
    if (!id) return ''
    const ability = getAbility(id)
    if (ability) return textOf(ability.name, language)
    const text = String(id).replace(/_/g, ' ').trim()
    return text.charAt(0).toUpperCase() + text.slice(1)
  }

  const listAbilities = (value: unknown): Ability[] => {
    if (Array.isArray(value)) {
      return value.filter(Boolean).map(item => {
        const id = item.id || item
        const ability = getAbility(id)
        const custom = typeof item === 'object' ? item : {}
        return { ...ability, ...custom, id, name: custom.name || getAbilityName(id), group: getAbilityGroup(ability || custom) }
      })
    }
    if (!value || typeof value !== 'object') return []
    const owned = value as { legacy?: string; myth?: string; active?: object; passive?: object }
    const slots: [string, (string | undefined)[]][] = [
      ['legacy', [owned.legacy]],
      ['active', Object.values(owned.active || {})],
      ['passive', Object.values(owned.passive || {})],
      ['myth', [owned.myth]],
    ]
    return slots.flatMap(([slot, ids]) => ids.filter(id => id !== undefined && id !== null && id !== '').map(id => {
      const ability = getAbility(id!)
      return { ...ability, id: id!, name: ability?.name || getAbilityName(id!), group: ability ? getAbilityGroup(ability) : slot }
    }))
  }

  const getCastable = (entity: MaybeCaster) => listAbilities(entity?.abilities).filter(ability => !isPassive(ability)).map(toSkill)
  const getPassive = (entity: MaybeCaster) => listAbilities(entity?.abilities).filter(isPassive).map(toSkill)

  const cast = <T extends MaybeCaster>(entity: T, skillId: string, targetName = '') => {
    const refuse = (message: string) => ({ updatedPlayer: entity as Caster, changes: {} as SkillChanges, success: false, message })
    if (!entity) return refuse('Personagem inválido.')
    const skill = getCastable(entity).find(({ id }) => id === skillId) || all[skillId]
    if (!skill) return refuse('Habilidade não encontrada.')

    const casterName = textOf(entity.name) || 'Herói'
    const { cooldown = 0, spent } = getAbilityUse(entity, skill.id)
    if (!canAct(entity)) return refuse(`${casterName} não pode agir agora.`)
    if (spent) return refuse(`${skill.name} só pode ser usada uma vez, e já foi.`)
    if (cooldown > 0) return refuse(`${skill.name} ainda recarrega por ${cooldown} ${cooldown === 1 ? 'turno' : 'turnos'}.`)

    const currentEnr = entity.enr ?? 0
    const energyCost = getEnergyCost(entity, skill)
    if (currentEnr < energyCost) return refuse(`Energia insuficiente para ${skill.name}: custa ${energyCost} ENR e restam ${currentEnr}.`)

    const enr = currentEnr - energyCost
    const lasts = skill.turnsDuration > 0
    const effects = lasts
      ? [
          ...getEffects(entity).filter(effect => effect.id !== skill.id),
          { id: skill.id, name: skill.name, icon: skill.icon, turnsRemaining: skill.turnsDuration, element: null },
        ]
      : getEffects(entity)
    const abilityUses = registerUse(entity, skill.id, { cooldown: skill.turnsCooldown, singleUse: skill.singleUse })
    const target = targetName ? ` em **${targetName}**` : ''
    const cost = energyCost > 0
      ? ` Gastou ${energyCost} ENR, restam ${enr}.`
      : skill.otherCost ? ` Custo: ${skill.otherCost}, a combinar com o Mestre.` : ''
    return {
      updatedPlayer: { ...entity, enr, effects, ...(abilityUses ? { abilityUses } : {}) } as Caster,
      changes: { ...(energyCost > 0 ? { enr } : {}), ...(lasts ? { effects } : {}), ...(abilityUses ? { abilityUses } : {}) } as SkillChanges,
      success: true,
      message: `**${casterName}** usou **${skill.name}**${target}.${cost}${skill.desc ? ` *${skill.desc}*` : ''}`,
    }
  }

  return { all, getAbility, getAbilityName, listAbilities, getCastable, getPassive, cast }
}

export type Skills = ReturnType<typeof createSkills>
