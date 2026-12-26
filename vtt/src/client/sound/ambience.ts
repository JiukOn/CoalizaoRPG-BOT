import { createNoise, playNoise, playTone, repeat, startDrone, startNoise } from './audio.ts'
import { createBackground } from './background.ts'

export type Theme = 'none' | 'dungeon' | 'forest' | 'storm' | 'tavern' | 'battle'

export const ambience = createBackground<Theme>({
  none: () => [],

  dungeon: output => [
    startDrone(output, [{ type: 'sawtooth', frequency: 55 }], { filter: { type: 'lowpass', from: 140, q: 4 }, level: 0.25 }),
    repeat(() => {
      const from = 1200 + Math.random() * 800
      playTone(output, { from, to: from * 0.4, bendsIn: 0.12, length: 0.15, level: 0.12 })
    }, 2800),
  ],

  forest: output => [
    startNoise(output, 4, { filter: { type: 'bandpass', from: 450, q: 1.5 }, level: 0.18 }),
    repeat(() => {
      const from = 2200 + Math.random() * 1200
      playTone(output, { from, to: from * 1.3, bendsIn: 0.08, length: 0.1, level: 0.06 })
    }, 3200),
  ],

  storm: output => {
    const thunder = createNoise(output, 2, true)
    return [
      startNoise(output, 3, { filter: { type: 'lowpass', from: 900 }, level: 0.35 }),
      repeat(() => playNoise(output, thunder, { filter: { type: 'lowpass', from: 120, to: 60 }, length: 1.8, level: 0.5 }), 7000),
    ]
  },

  tavern: output => [
    startNoise(output, 3, { filter: { type: 'bandpass', from: 320, q: 0.8 }, level: 0.2 }),
    repeat(() => playTone(output, { type: 'triangle', from: 160 + Math.random() * 200, length: 0.04, level: 0.08 }), 450),
  ],

  battle: output => [
    startDrone(output, [{ type: 'sawtooth', frequency: 65 }], { filter: { type: 'lowpass', from: 180 }, level: 0.18 }),
    repeat(() => playTone(output, { from: 90, to: 35, bendsIn: 0.25, length: 0.3, level: 0.5 }), 800),
  ],
}, 'none', 0)
