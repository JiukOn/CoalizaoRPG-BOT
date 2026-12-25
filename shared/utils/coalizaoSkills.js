import { SKILLS } from './abilityCatalog.js'

export { getEnergyCost } from '../../src/rules/skills.ts'

export const COALIZAO_SKILLS = SKILLS.all
export const getCastableSkills = SKILLS.getCastable
export const getPassiveSkills = SKILLS.getPassive
export const castCoalizaoSkill = SKILLS.cast
