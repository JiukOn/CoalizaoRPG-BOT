import { describe, expect, it } from 'vitest'
import { createParticles, isWeather, moveParticles } from './weather.ts'

const area = { width: 800, height: 600 }

describe('clima do mapa', () => {
  it('conhece só os climas que sabe desenhar', () => {
    expect(isWeather('rain')).toBe(true)
    expect(isWeather('none')).toBe(false)
  })

  it('faz a chuva cair e as brasas subirem', () => {
    for (const [weather, direction] of [['rain', 1], ['embers', -1]] as const) {
      const particles = createParticles(weather, area)
      const [first] = particles
      first!.y = 300
      moveParticles(particles, weather, area)
      expect(Math.sign(first!.y - 300)).toBe(direction)
    }
  })

  it('devolve ao alto a gota que saiu do mapa', () => {
    const particles = createParticles('rain', area)
    particles[0]!.y = 700
    moveParticles(particles, 'rain', area)
    expect(particles[0]!.y).toBe(-10)
  })
})
