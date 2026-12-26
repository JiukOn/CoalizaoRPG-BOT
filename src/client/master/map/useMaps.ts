import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../database/database.ts'
import { diffMap, type MapState } from '../../../rules/mapPatch.ts'
import { emptyMap, openMap, storeMap, type StoredMap, type TableMap } from './tableMap.ts'

export interface MapEntry {
  id: number
  name: string
}

export type ChangeMap = (change: Partial<TableMap> | ((map: TableMap) => TableMap)) => void

const ACTIVE_KEY = 'vtt_active_map'
const SAVE_DELAY_MS = 1000
const UNOPENED = 0

const asState = (map: TableMap) => map as unknown as MapState

export async function listMaps(): Promise<StoredMap[]> {
  return db.transaction('rw', db.maps, async () => {
    if (await db.maps.count() === 0) {
      await db.maps.add({ ...emptyMap('Mapa 1'), campaignId: 'coalizao', createdAt: new Date().toISOString() })
    }
    return db.maps.toArray()
  })
}

export function pickActive(maps: StoredMap[]): StoredMap | undefined {
  const wanted = Number(localStorage.getItem(ACTIVE_KEY))
  return maps.find(({ id }) => id === wanted) ?? maps[0]
}

export function useMaps(isOnline: boolean, broadcast: (type: string, data: object) => unknown) {
  const [entries, setEntries] = useState<MapEntry[]>([])
  const [map, setMap] = useState<TableMap>(() => openMap({ id: UNOPENED }))
  const latest = useRef(map)
  const saved = useRef(map)
  const sent = useRef<TableMap | null>(null)

  const save = useCallback(async () => {
    const current = latest.current
    if (current.id === UNOPENED || saved.current === current) return
    try {
      const { id, ...content } = storeMap(current)
      await db.maps.update(id, content)
      saved.current = current
    } catch (error) {
      console.error('Não consegui guardar o mapa:', error)
    }
  }, [])

  const show = useCallback((record: StoredMap) => {
    const opened = openMap(record)
    saved.current = opened
    latest.current = opened
    localStorage.setItem(ACTIVE_KEY, String(opened.id))
    setMap(opened)
  }, [])

  useEffect(() => {
    void listMaps().then(records => {
      setEntries(records.map(({ id, name }) => ({ id, name })))
      const active = pickActive(records)
      if (active) show(active)
    })
    return () => { void save() }
  }, [show, save])

  useEffect(() => {
    latest.current = map
    if (map.id === UNOPENED) return
    if (!isOnline) {
      sent.current = null
    } else if (!sent.current) {
      if (broadcast('map_update', storeMap(map))) sent.current = map
    } else {
      const patch = diffMap(asState(sent.current), asState(map))
      if (patch && broadcast('map_patch', patch)) sent.current = map
    }
    const timer = setTimeout(save, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [map, isOnline, broadcast, save])

  const change = useCallback<ChangeMap>(next => {
    setMap(current => (typeof next === 'function' ? next(current) : { ...current, ...next }))
  }, [])

  const open = async (id: number) => {
    if (id === map.id) return
    await save()
    const record = await db.maps.get(id)
    if (record) show(record)
  }

  const create = async () => {
    await save()
    const name = `Mapa ${entries.length + 1}`
    const content = emptyMap(name)
    const id = await db.maps.add({ ...content, campaignId: 'coalizao', createdAt: new Date().toISOString() })
    setEntries(current => [...current, { id, name }])
    show({ ...content, id })
  }

  const rename = async (id: number, name: string) => {
    await db.maps.update(id, { name })
    setEntries(current => current.map(entry => (entry.id === id ? { id, name } : entry)))
    if (id === map.id) change({ name })
  }

  const remove = async (id: number) => {
    const others = entries.filter(entry => entry.id !== id)
    const next = others[0]
    if (!next) return
    if (id === map.id) await open(next.id)
    await db.maps.delete(id)
    setEntries(others)
  }

  return { entries, map, change, open, create, rename, remove }
}
