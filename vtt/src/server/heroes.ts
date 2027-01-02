import type { FichasDoBot } from '@coalizao/compartilhado/mensagens.ts'
import { getI18nText } from '../rules/text.ts'
import { isHero, listEntities, type GameState, type Id, type TableEntity } from './gameState.ts'

interface Table {
  roster: TableEntity[]
  gameState: GameState | null
  sheets: FichasDoBot | null
}

const nameOf = (hero: TableEntity) => getI18nText(hero.name)
const fullNameOf = (hero: TableEntity) => `${nameOf(hero)} ${getI18nText(hero.surname)}`.trim()

function heroesOf(roster: TableEntity[], gameState: GameState | null): TableEntity[] {
  return roster.length > 0 ? roster : listEntities(gameState).filter(isHero)
}

export function findHero(roster: TableEntity[], gameState: GameState | null, heroId: Id): TableEntity | null {
  return heroesOf(roster, gameState).find(({ id }) => String(id) === String(heroId)) ?? null
}

const simplify = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

export function findHeroByCharacter(roster: TableEntity[], gameState: GameState | null, character: string) {
  const wanted = simplify(character)
  const unique = new Map(heroesOf(roster, gameState).map(hero => [String(hero.id), hero]))
  const heroes = [...unique.values()]
  const named = heroes.filter(hero => simplify(fullNameOf(hero)) === wanted)
  const found = named.length > 0 ? named : heroes.filter(hero => simplify(nameOf(hero)) === wanted)
  const [hero] = found
  return hero && found.length === 1 ? { id: hero.id, name: nameOf(hero) } : null
}

export function findHeroOfPlayer({ roster, gameState, sheets }: Table, character: string) {
  const link = sheets?.ligadas.find(({ aba }) => simplify(aba) === simplify(character))
  const hero = link && findHero(roster, gameState, link.heroi)
  return hero?.id != null ? { id: hero.id, name: nameOf(hero) } : findHeroByCharacter(roster, gameState, character)
}
