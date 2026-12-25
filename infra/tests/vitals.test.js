import { describe, expect, it } from 'vitest'
import { withVitals } from '../../shared/utils/vitals.js'

describe('withVitals', () => {
  it('começa com vida e energia cheias quando a ficha não informa os valores', () => {
    expect(withVitals({ entityType: 'hero', attributes: { vit: 7, enr: 5 }, multipliers: { vit: 2, enr: 1 } })).toMatchObject({ hp: 14, maxHp: 14, enr: 5, maxEnr: 5 })
  })

  it('respeita os valores que já existem, inclusive zero', () => {
    expect(withVitals({ hp: 0, maxHp: 30, enr: 2, maxEnr: 8 })).toMatchObject({ hp: 0, maxHp: 30, enr: 2, maxEnr: 8 })
  })

  it('aceita a ausência de herói', () => {
    expect(withVitals(undefined)).toBeUndefined()
  })
})
