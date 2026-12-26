import { useCallback, useEffect, useState } from 'react'
import { db } from '../database/database.ts'

export interface CatalogRecord {
  id: string | number
  name?: string | object | null
  [key: string]: unknown
}

type TableName = 'characters' | 'npcs' | 'creatures' | 'abilities' | 'items' | 'domains' | 'sessionNotes'

interface Table {
  get: (id: string | number) => Promise<CatalogRecord | undefined>
  toArray: () => Promise<CatalogRecord[]>
  put: (record: CatalogRecord) => Promise<unknown>
  update: (id: string | number, changes: object) => Promise<unknown>
  add: (record: Omit<CatalogRecord, 'id'>) => Promise<unknown>
  delete: (id: string | number) => Promise<void>
}

export function getTable(name: TableName): Table {
  return (db as unknown as Record<TableName, Table>)[name]
}

export function useRecords(name: TableName) {
  const [records, setRecords] = useState<CatalogRecord[] | null>(null)

  const reload = useCallback(async () => {
    try {
      setRecords(await getTable(name).toArray())
    } catch (error) {
      console.error(`Falha ao ler ${name}:`, error)
      setRecords(current => current ?? [])
    }
  }, [name])

  useEffect(() => {
    let active = true
    getTable(name).toArray()
      .then(list => { if (active) setRecords(list) })
      .catch(error => {
        console.error(`Falha ao ler ${name}:`, error)
        if (active) setRecords([])
      })
    window.addEventListener('vtp:data_changed', reload)
    window.addEventListener('vtp:roster_changed', reload)
    return () => {
      active = false
      window.removeEventListener('vtp:data_changed', reload)
      window.removeEventListener('vtp:roster_changed', reload)
    }
  }, [name, reload])

  return { records, reload }
}
