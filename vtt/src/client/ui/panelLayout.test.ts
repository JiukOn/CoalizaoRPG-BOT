import { describe, expect, it } from 'vitest'
import { closeStacked, findSpot, FIRST_SPOT } from './panelLayout.ts'

describe('lugar dos painéis', () => {
  it('usa a primeira coluna, depois a do lado, depois troca o mais novo', () => {
    expect(findSpot({}, [], [], 1400)).toEqual({ spot: FIRST_SPOT })
    const first = { id: 'dados', left: 984, right: 1384 }
    expect(findSpot({}, [first], ['dados'], 1400)).toEqual({ spot: { right: 426, top: 68 } })
    const second = { id: 'conversa', left: 500, right: 974 }
    const layout = { conversa: { spot: { right: 426, top: 68 } } }
    expect(findSpot(layout, [second, first], ['dados', 'conversa'], 1400)).toEqual({ spot: { right: 426, top: 68 }, replaced: 'conversa' })
  })

  it('fecha o painel que ficou em cima de outro', () => {
    const spot = { right: 16, top: 68 }
    expect(closeStacked({ dados: { mode: 'open', spot }, conversa: { mode: 'open', spot }, ficha: { mode: 'open', spot, x: 10, y: 10 } })).toMatchObject({
      dados: { mode: 'open' }, conversa: { mode: 'closed' }, ficha: { mode: 'open' },
    })
  })
})
