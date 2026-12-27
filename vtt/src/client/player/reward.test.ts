import { expect, it } from 'vitest'
import { describeReward } from './reward.ts'

it('conta o que o herói ganhou e perdeu', () => {
  expect(describeReward({ xp: 20, money: 1500 })).toBe('Você recebeu 20 de XP e 1.500 ₾. Já está na sua ficha da planilha.')
  expect(describeReward({ xp: 5, money: -100 })).toBe('Você recebeu 5 de XP e perdeu 100 ₾. Já está na sua ficha da planilha.')
})
