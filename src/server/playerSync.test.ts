import { describe, expect, it } from 'vitest'
import { applyMapPatch } from '../rules/mapPatch.ts'
import type { MapState } from '../rules/mapPatch.ts'
import type { GameState } from './gameState.ts'
import { createPictures } from './pictures.ts'
import { createPlayerSync } from './playerSync.ts'

interface StateView { entityMap: Record<string, unknown>, currentEntityName?: string }
interface PatchView { fields: Record<string, unknown> }

function openTable() {
  const hero = { id: 'ana', tableId: 1, name: 'Ana', classId: 'monk', mapX: 75, mapY: 75, visionRadius: 2 }
  const boss = { id: 'boss', tableId: 2, name: 'Emboscada', entityType: 'creature', mapX: 975, mapY: 75 }
  const game: GameState = { order: [hero, boss], currentIndex: 1, entityMap: { 1: hero, 2: boss } }
  let map: MapState = { fogEnabled: true, gridConfig: { size: 50 }, wallSegments: [], revealedCells: [] }
  const inbox: { type: string, data: StateView & PatchView }[] = []
  const player = { characterId: 'ana', ws: { readyState: 1, send: (raw: string) => { inbox.push(JSON.parse(raw)) } } }
  const pictures = createPictures()
  const sync = createPlayerSync({ players: () => [player], gameState: () => game, mapState: () => map, pictures })
  const move = (key: string, mapX: number) => {
    const entity = { ...game.entityMap[key], mapX }
    game.entityMap[key] = entity
    sync.sendEntityChanges({ key, entity }, { mapX })
  }
  const patchMap = (patch: Parameters<typeof applyMapPatch>[1]) => {
    map = applyMapPatch(map, patch)
    sync.sendMapPatch(patch)
  }
  return { sync, pictures, player, inbox, move, patchMap }
}

describe('o que cada jogador recebe', () => {
  it('não conta quem está sob a névoa, nem na ordem de turno', () => {
    const { sync, player, inbox, move } = openTable()
    const { gameState } = sync.snapshot(player)
    expect(Object.keys(gameState!.entityMap)).toEqual(['1'])
    expect(gameState!.order[1]).toEqual({ id: 'oculto-1', name: 'Oculto' })
    sync.sendTurnChange({ order: [{ id: 1, name: 'Ana' }, { id: 2, name: 'Emboscada' }], currentIndex: 1, currentEntityName: 'Emboscada' })
    expect(inbox.pop()!.data.currentEntityName).toBe('Oculto')
    move('2', 900)
    expect(inbox).toEqual([])
  })

  it('mostra o inimigo quando entra na visão e o esconde quando sai', () => {
    const { sync, player, inbox, move } = openTable()
    sync.snapshot(player)
    move('2', 125)
    expect(inbox.pop()).toMatchObject({ type: 'game_state', data: { entityMap: { 2: { name: 'Emboscada' } } } })
    move('2', 130)
    expect(inbox.pop()).toEqual({ type: 'entity_update', data: { id: '2', changes: { mapX: 130 } } })
    move('2', 975)
    expect(JSON.stringify(inbox.pop())).not.toContain('Emboscada')
  })

  it('manda o endereço da imagem do mapa, não a imagem', () => {
    const { sync, pictures, player, inbox, patchMap } = openTable()
    const picture = `data:image/png;base64,${Buffer.from('mapa da taverna').toString('base64')}`
    patchMap({ fields: { imageData: picture }, revealed: [], hidden: [] })
    const { fields } = inbox.find(m => m.type === 'map_patch')!.data
    expect(fields).toEqual({ image: expect.stringMatching(/^\/api\/map-image\/\w{64}$/) })
    expect(sync.snapshot(player).mapState).toMatchObject(fields)
    expect(JSON.stringify(sync.snapshot(player))).not.toContain('base64')
    const id = String(fields.image).split('/').at(-1)!
    expect(pictures.find(id)?.bytes.toString()).toBe('mapa da taverna')
    patchMap({ fields: { imageData: null }, revealed: [], hidden: [] })
    expect(sync.snapshot(player).mapState).toMatchObject({ image: null })
    expect(pictures.find('outra')).toBeNull()
  })

  it('mostra o inimigo quando o Mestre revela o lugar ou desliga a névoa', () => {
    const { sync, player, inbox, patchMap } = openTable()
    sync.snapshot(player)
    patchMap({ fields: {}, revealed: ['19,1'], hidden: [] })
    expect(inbox.map(m => m.type)).toEqual(['map_patch', 'game_state'])
    patchMap({ fields: {}, revealed: [], hidden: ['19,1'] })
    expect(inbox.at(-1)!.data.entityMap[2]).toBeUndefined()
    patchMap({ fields: { fogEnabled: false, markers: [{ id: 1 }, { id: 2, revealed: true }] }, revealed: [], hidden: [] })
    expect(inbox.at(-2)!.data.fields.markers).toEqual([{ id: 2, revealed: true }])
    expect(inbox.at(-1)!.data.entityMap[2]).toBeDefined()
  })
})
