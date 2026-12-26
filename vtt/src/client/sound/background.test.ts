import { expect, it } from 'vitest'
import { createBackground } from './background.ts'

const create = () => createBackground({ off: () => [], combat: () => [] }, 'off', 0)

it('troca a faixa e ignora nomes desconhecidos', () => {
  const music = create()
  expect(music.current()).toBe('off')
  music.play('combat')
  music.play('toString' as 'combat')
  expect(music.current()).toBe('combat')
})

it('mantém o volume entre 0 e 1', () => {
  const music = create()
  music.setVolume(1.5)
  expect(music.volume()).toBe(1)
  music.setVolume(-0.2)
  expect(music.volume()).toBe(0)
})
