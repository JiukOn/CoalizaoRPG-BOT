import { useCallback, useEffect, useRef } from 'react'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { toTableEntity } from '@shared/utils/tableEntity.js'
import { getEntityKind, isSameRecord, type Entity } from '../../../rules/entity.ts'
import { clearNearDeathOnHeal } from '../../../rules/nearDeath.ts'
import { useLocalStorage } from '../../useLocalStorage.ts'
import { getTable, type CatalogRecord } from '../catalog/records.ts'
import { useServer } from '../connection/useServer.ts'
import type { MapBeing } from '../map/useMapTools.ts'
import type { UpdateBeing } from './being.ts'
import { refreshHeroes, toRosterEntry } from './roster.ts'

type ItemsById = Map<string | number, CatalogRecord>

const seat = toTableEntity as unknown as (record: object, itemsById?: ItemsById) => MapBeing

async function loadItems(): Promise<ItemsById> {
  try {
    return new Map((await getTable('items').toArray()).map(item => [item.id, item]))
  } catch {
    return new Map()
  }
}

export function useBeings() {
  const { isOnline, broadcast } = useServer()
  const [beings, setBeings] = useLocalStorage<MapBeing[]>('vtp_tableEntities', [])
  const latest = useRef(beings)
  useEffect(() => { latest.current = beings }, [beings])

  const update = useCallback<UpdateBeing>((tableId, changes) => {
    const updates = clearNearDeathOnHeal(changes) as Partial<MapBeing>
    const isTarget = ({ tableId: key, id }: MapBeing) => key === tableId || id === tableId
    const hero = latest.current.find(being => isTarget(being) && being.id != null && getEntityKind(being) === 'hero')
    setBeings(current => current.map(being => (isTarget(being) ? { ...being, ...updates } : being)))
    if (hero?.id != null) getTable('characters').update(hero.id, updates).catch(error => console.error('Não consegui guardar a ficha:', error))
    if (isOnline) broadcast('entity_update', { id: tableId, changes: updates })
  }, [isOnline, broadcast, setBeings])

  const add = async (record: Entity): Promise<MapBeing | null> => {
    const seated = getEntityKind(record) === 'hero' && latest.current.find(being => isSameRecord(being, record))
    if (seated) return seated
    const being = { ...seat(record, await loadItems()), tableId: Date.now() + Math.random() }
    setBeings(current => [...current, being])
    return null
  }

  const remove = (record: Entity) => setBeings(current => current.filter(being => !isSameRecord(being, record)))

  useEffect(() => {
    const follow = (event: Event) => {
      const { id, changes } = (event as CustomEvent<{ id: string | number, changes: object }>).detail
      setBeings(current => current.map(being => (being.id === id && getEntityKind(being) === 'hero' ? seat({ ...being, ...changes }) : being)))
    }
    window.addEventListener('vtp:hero_changed', follow)
    return () => window.removeEventListener('vtp:hero_changed', follow)
  }, [setBeings])

  useEffect(() => {
    const follow = (event: Event) => {
      const { id, changes } = (event as CustomEvent<{ data?: { id?: number, changes?: Partial<MapBeing> } }>).detail.data ?? {}
      if (id != null && changes) update(id, changes as Parameters<UpdateBeing>[1])
    }
    window.addEventListener('vtp:token_move', follow)
    return () => window.removeEventListener('vtp:token_move', follow)
  }, [update])

  useEffect(() => {
    const syncRoster = async () => {
      try {
        const items = await loadItems()
        const heroes = (await getTable('characters').toArray()).map(hero => seat(hero, items))
        setBeings(current => refreshHeroes(current, heroes).map(being => (typeof being.name === 'string' ? being : { ...being, name: getEntityName(being.name) })))
        if (isOnline) broadcast('roster_update', { characters: heroes.map(toRosterEntry) })
      } catch (error) {
        console.error('Não consegui atualizar a lista de heróis:', error)
      }
    }
    void syncRoster()
    window.addEventListener('vtp:roster_changed', syncRoster)
    return () => window.removeEventListener('vtp:roster_changed', syncRoster)
  }, [isOnline, broadcast, setBeings])

  return { beings, setBeings, update, add, remove }
}
