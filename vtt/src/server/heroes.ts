import { getI18nText } from '../rules/text.ts'
import { isHero, listEntities, type GameState, type Id, type TableEntity } from './gameState.ts'

const nameOf = (hero: TableEntity) => getI18nText(hero.name)
const fullNameOf = (hero: TableEntity) => `${nameOf(hero)} ${getI18nText(hero.surname)}`.trim()
const passwordOf = (hero: TableEntity) => String(hero.password ?? '').trim()
const isSameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function heroesOf(roster: TableEntity[], gameState: GameState | null): TableEntity[] {
  return roster.length > 0 ? roster : listEntities(gameState).filter(isHero)
}

export function findHero(roster: TableEntity[], gameState: GameState | null, { characterId, playerName }: { characterId?: Id, playerName: string }) {
  const heroes = heroesOf(roster, gameState)
  if (characterId !== undefined && characterId !== '') return heroes.find(({ id }) => String(id) === String(characterId)) ?? null
  return heroes.find(hero => isSameText(nameOf(hero), playerName) || isSameText(fullNameOf(hero), playerName)) ?? null
}

export function checkHeroPassword(hero: TableEntity, password = ''): boolean {
  const expected = passwordOf(hero)
  return !expected || expected === password.trim()
}

export function listHeroes(roster: TableEntity[], gameState: GameState | null) {
  const unique = new Map(heroesOf(roster, gameState).map(hero => [String(hero.id), hero]))
  return [...unique.values()].map(hero => ({
    id: hero.id,
    name: nameOf(hero),
    classId: hero.classId,
    level: hero.level,
    avatar: hero.avatar,
    hasPassword: passwordOf(hero) !== '',
  }))
}
