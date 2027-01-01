import { expect, it } from 'vitest'
import type { MapBeing } from '../map/useMapTools.ts'
import { diffBeings } from './diffBeings.ts'

const being = (fields: object) => ({ tableId: 1, name: 'Ana', mapX: 10, effects: [], ...fields }) as unknown as MapBeing

it('manda só o que mudou em cada ser da mesa', () => {
  const [ana, lobo] = [being({}), being({ tableId: 2, name: 'Lobo', avatar: 'data:image/png;base64,AAAA' })]
  expect(diffBeings([ana, lobo], [ana, { ...lobo, mapX: 60, hp: 3 }])).toEqual([{ id: 2, changes: { mapX: 60, hp: 3 } }])
  expect(diffBeings([ana, lobo], [ana, { ...lobo }])).toEqual([])
  expect(diffBeings([ana], [{ ...ana, effects: null } as unknown as MapBeing])).toEqual([{ id: 1, changes: { effects: null } }])
})

it('pede a mesa inteira quando alguém entra, sai, troca de lugar ou perde um campo', () => {
  const [ana, lobo] = [being({}), being({ tableId: 2 })]
  const semLugar = Object.fromEntries(Object.entries(ana).filter(([field]) => field !== 'mapX'))
  expect(diffBeings([ana], [ana, lobo])).toBeNull()
  expect(diffBeings([ana, lobo], [ana])).toBeNull()
  expect(diffBeings([ana, lobo], [lobo, ana])).toBeNull()
  expect(diffBeings([ana], [semLugar as unknown as MapBeing])).toBeNull()
  expect(diffBeings([ana], [{ ...ana, mapX: undefined } as unknown as MapBeing])).toBeNull()
})
