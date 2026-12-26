import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getEntityKind } from '../../../rules/entity.ts'
import type { MapBeing } from '../map/useMapTools.ts'

type StoredHero = MapBeing & { surname?: string, password?: string, tokenImage?: string }

export function toRosterEntry(hero: StoredHero) {
  const password = hero.password ?? ''
  return {
    id: hero.id,
    name: [getEntityName(hero.name), hero.surname].filter(Boolean).join(' '),
    classId: hero.classId ?? '',
    level: hero.level || 1,
    avatar: hero.tokenImage || hero.avatar || '',
    hasPassword: password.trim().length > 0,
    password,
  }
}

export function refreshHeroes(beings: MapBeing[], heroes: MapBeing[]): MapBeing[] {
  return beings.map(being => {
    const hero = getEntityKind(being) === 'hero' ? heroes.find(({ id }) => id != null && id === being.id) : undefined
    if (!hero) return being
    return {
      ...being,
      ...hero,
      tableId: being.tableId,
      mapX: being.mapX ?? hero.mapX,
      mapY: being.mapY ?? hero.mapY,
      effects: being.effects ?? hero.effects,
    }
  })
}
