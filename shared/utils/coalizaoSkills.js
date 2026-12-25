import { BASE_ABILITIES } from '@data/skills/index.js'
import { getAbilityGroup, listAbilities } from './abilityCatalog.js'
import { getAbilityUse, registerUse } from '../../src/rules/abilityUses.ts'
import { canAct, getAuraEnergyCost } from '../../src/rules/effects.ts'
import { getI18nText } from './entityFormatting.js'

const GROUP_ICONS = { legacy: 'magia', active: 'raio', myth: 'estrela', single_use: 'pergaminho', descent: 'coroa' }

function toCastable(ability) {
  const group = ability.group || getAbilityGroup(ability)
  const energy = /^(\d+) ENR$/.exec(ability.cost || '')
  return {
    id: ability.id,
    name: getI18nText(ability.name),
    icon: GROUP_ICONS[group] || 'raio',
    category: group,
    enrCost: energy ? Number(energy[1]) : 0,
    otherCost: energy ? '' : ability.cost || '',
    turnsDuration: ability.turns_duration || 0,
    turnsCooldown: ability.turns_cooldown || 0,
    singleUse: Boolean(ability.single_use),
    desc: getI18nText(ability.description),
  }
}

export function getEnergyCost(entity, skill) {
  return skill.enrCost > 0 ? skill.enrCost + getAuraEnergyCost(entity) : 0
}

export const COALIZAO_SKILLS = Object.fromEntries(
  BASE_ABILITIES.filter(ability => ability.category === 'active').map(ability => [ability.id, toCastable(ability)])
)

const isPassive = ability => (ability.category || ability.group) === 'passive'

export function getCastableSkills(entity) {
  return listAbilities(entity?.abilities).filter(ability => !isPassive(ability)).map(toCastable)
}

export function getPassiveSkills(entity) {
  return listAbilities(entity?.abilities).filter(isPassive).map(toCastable)
}

export function castCoalizaoSkill(entity, skillId, targetName = '') {
  if (!entity) return { updatedPlayer: entity, success: false, message: 'Personagem inválido.' }

  const skill = getCastableSkills(entity).find(s => s.id === skillId) || COALIZAO_SKILLS[skillId]
  if (!skill) return { updatedPlayer: entity, success: false, message: 'Habilidade não encontrada.' }

  const refuse = message => ({ updatedPlayer: entity, success: false, message })
  const { cooldown, spent } = getAbilityUse(entity, skill.id)
  if (!canAct(entity)) return refuse(`${getI18nText(entity.name) || 'Herói'} não pode agir agora.`)
  if (spent) return refuse(`${skill.name} só pode ser usada uma vez, e já foi.`)
  if (cooldown > 0) return refuse(`${skill.name} ainda recarrega por ${cooldown} ${cooldown === 1 ? 'turno' : 'turnos'}.`)

  const currentEnr = entity.enr ?? 0
  const energyCost = getEnergyCost(entity, skill)
  if (currentEnr < energyCost) {
    return {
      updatedPlayer: entity,
      success: false,
      message: `Energia insuficiente para ${skill.name}: custa ${energyCost} ENR e restam ${currentEnr}.`,
    }
  }

  const enr = currentEnr - energyCost
  const effects = (Array.isArray(entity.effects) ? entity.effects : []).filter(effect => skill.turnsDuration <= 0 || effect.id !== skill.id)
  if (skill.turnsDuration > 0) {
    effects.push({ id: skill.id, name: skill.name, icon: skill.icon, turnsRemaining: skill.turnsDuration, element: null })
  }

  const abilityUses = registerUse(entity, skill.id, { cooldown: skill.turnsCooldown, singleUse: skill.singleUse })
  const target = targetName ? ` em **${targetName}**` : ''
  const cost = energyCost > 0
    ? ` Gastou ${energyCost} ENR, restam ${enr}.`
    : skill.otherCost ? ` Custo: ${skill.otherCost}, a combinar com o Mestre.` : ''
  return {
    updatedPlayer: { ...entity, enr, effects, ...(abilityUses ? { abilityUses } : {}) },
    changes: { ...(energyCost > 0 ? { enr } : {}), ...(skill.turnsDuration > 0 ? { effects } : {}), ...(abilityUses ? { abilityUses } : {}) },
    success: true,
    message: `**${getI18nText(entity.name) || 'Herói'}** usou **${skill.name}**${target}.${cost}${skill.desc ? ` *${skill.desc}*` : ''}`,
  }
}
