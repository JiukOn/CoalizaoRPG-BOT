import type { MudancaDoBot } from '@coalizao/compartilhado/mensagens.ts'
import { liveQuery } from 'dexie'
import { useEffect, useRef } from 'react'
import type { Item } from '../../../rules/equipment.ts'
import { getTable } from '../catalog/records.ts'
import { useServer } from '../connection/useServer.ts'
import { db } from '../database/database.ts'
import { applyToHero, getHeroName, readHero, type Items, type Refusal, type SheetHero } from './heroSheet.ts'

const SETTLE_MS = 700

async function loadItems(): Promise<Items> {
  return new Map((await getTable('items').toArray()).map(item => [String(item.id), item as unknown as Item]))
}

const findHero = async (id: string) => (await getTable('characters').toArray()).find(hero => String(hero.id) === id)

async function applyChanges({ heroi, mudancas }: MudancaDoBot): Promise<Refusal[]> {
  const items = await loadItems()
  const result = await db.transaction('rw', db.characters, async () => {
    const hero = await findHero(heroi)
    if (!hero) return null
    const { changes, refused } = applyToHero(hero as SheetHero, mudancas, items)
    if (Object.keys(changes).length > 0) await getTable('characters').update(hero.id, changes)
    return { id: hero.id, changes, refused }
  })
  if (!result) return []
  if (Object.keys(result.changes).length > 0) {
    window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
    window.dispatchEvent(new CustomEvent('vtp:hero_changed', { detail: { id: result.id, changes: result.changes } }))
  }
  return result.refused
}

export function useSheetSync() {
  const { sheets, sendSheet } = useServer()
  const sent = useRef(new Map<string, string>())
  const seen = useRef<object | null>(null)
  const restart = sheets?.recomecar ? sheets : null
  const linked = sheets?.ligadas.map(({ heroi }) => heroi).join('\n') ?? ''

  useEffect(() => {
    if (sheets && sheets !== seen.current && sheets.recomecar) sent.current.clear()
    seen.current = sheets
  }, [sheets])

  useEffect(() => {
    if (!linked) return
    const ids = linked.split('\n')
    for (const id of sent.current.keys()) if (!ids.includes(id)) sent.current.delete(id)

    const tell = async (id: string, refused: Refusal[] = []) => {
      const hero = await findHero(id) as SheetHero | undefined
      if (!hero) return
      const message = { type: 'bot_ficha_atual' as const, heroi: id, nome: getHeroName(hero), campos: readHero(hero, await loadItems()) }
      const text = JSON.stringify(message)
      if (refused.length === 0 && sent.current.get(id) === text) return
      if (sendSheet({ ...message, ...(refused.length > 0 && { recusas: refused }) })) sent.current.set(id, text)
    }
    const report = (error: unknown) => console.error('Não consegui trocar a ficha com a planilha:', error)
    const tellAll = () => { for (const id of ids) tell(id).catch(report) }

    let timer: ReturnType<typeof setTimeout> | undefined
    const watching = liveQuery(() => db.characters.toArray()).subscribe(() => {
      clearTimeout(timer)
      timer = setTimeout(tellAll, SETTLE_MS)
    })
    const follow = (event: Event) => {
      const message = (event as CustomEvent<MudancaDoBot>).detail
      applyChanges(message).then(refused => tell(message.heroi, refused)).catch(report)
    }
    window.addEventListener('vtp:bot_ficha_mudar', follow)
    return () => {
      clearTimeout(timer)
      watching.unsubscribe()
      window.removeEventListener('vtp:bot_ficha_mudar', follow)
    }
  }, [linked, restart, sendSheet])
}
