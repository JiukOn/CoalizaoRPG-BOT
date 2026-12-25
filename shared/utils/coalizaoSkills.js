import { BASE_ABILITIES } from '@data/skills/index.js'
import { getAbilityGroup, listAbilities } from './abilityCatalog.js'
import { getI18nText } from './entityFormatting.js'

const GROUP_ICONS = { legacy: 'magia', active: 'raio', myth: 'estrela', single_use: 'pergaminho', descent: 'coroa' }

function toCastable(ability) {
  const group = getAbilityGroup(ability)
  const energy = /^(\d+) ENR$/.exec(ability.cost || '')
  return {
    id: ability.id,
    name: getI18nText(ability.name),
    icon: GROUP_ICONS[group] || 'raio',
    category: group,
    enrCost: energy ? Number(energy[1]) : 0,
    otherCost: energy ? '' : ability.cost || '',
    turnsDuration: ability.turns_duration || 0,
    desc: getI18nText(ability.description),
  }
}

export const COALIZAO_SKILLS = Object.fromEntries(
  BASE_ABILITIES.filter(ability => ability.category === 'active').map(ability => [ability.id, toCastable(ability)])
)

export function getCastableSkills(playerEntity) {
  return listAbilities(playerEntity?.abilities).map(ability => COALIZAO_SKILLS[ability.id]).filter(Boolean)
}

/**
 * Casts a Coalizão skill, checking ENR and applying effects
 * @param {object} playerEntity
 * @param {string} skillId
 * @returns {{ updatedPlayer: object, success: boolean, message: string }}
 */
export function castCoalizaoSkill(playerEntity, skillId) {
  if (!playerEntity) return { updatedPlayer: playerEntity, success: false, message: 'Personagem inválido.' }

  const skill = COALIZAO_SKILLS[skillId]
  if (!skill) return { updatedPlayer: playerEntity, success: false, message: 'Habilidade não encontrada.' }

  const currentEnr = playerEntity.enr ?? 0
  const cost = skill.enrCost || 0

  if (currentEnr < cost) {
    return {
      updatedPlayer: playerEntity,
      success: false,
      message: `Energia insuficiente! Você precisa de ${cost} ENR (Possui ${currentEnr} ENR).`,
    }
  }

  const nextEnr = currentEnr - cost

  // Add active effect
  const activeEffects = Array.isArray(playerEntity.effects) ? [...playerEntity.effects] : []
  if (skill.turnsDuration > 0) {
    activeEffects.push({
      id: skill.id,
      name: skill.name,
      icon: skill.icon,
      turnsRemaining: skill.turnsDuration,
      element: null,
    })
  }

  const updatedPlayer = {
    ...playerEntity,
    enr: nextEnr,
    effects: activeEffects,
  }

  return {
    updatedPlayer,
    success: true,
    message: `**${playerEntity.name || 'Herói'}** conjurou **${skill.name}** (gastou ${cost} ENR, restam ${nextEnr})! *${skill.desc}*`,
  }
}
