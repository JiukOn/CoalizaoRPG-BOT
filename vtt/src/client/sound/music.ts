import { playTone, repeat, startDrone } from './audio.ts'
import { createBackground } from './background.ts'

const CHIMES = [164.81, 220, 277.18, 329.63]
const CHORD = [130.81, 164.81, 196]

export const MOODS = [
  { id: 'off', label: 'Silêncio' },
  { id: 'exploration', label: 'Exploração' },
  { id: 'combat', label: 'Combate' },
  { id: 'tavern', label: 'Taverna / Santuário' },
  { id: 'boss', label: 'Clímax / Chefe' },
] as const

export type Mood = (typeof MOODS)[number]['id']

export const music = createBackground<Mood>({
  off: () => [],

  exploration: output => [
    startDrone(output, [{ type: 'sine', frequency: 55 }, { type: 'triangle', frequency: 110 }], { filter: { type: 'lowpass', from: 400 }, level: 0.25, fadeIn: 2 }),
    repeat(() => playTone(output, { from: CHIMES[Math.floor(Math.random() * CHIMES.length)]!, attack: 0.5, length: 3, level: 0.12 }), 4000),
  ],

  combat: output => {
    let beat = 0
    return [
      startDrone(output, [{ type: 'sawtooth', frequency: 43.65 }], { filter: { type: 'lowpass', from: 280 }, level: 0.3, fadeIn: 1 }),
      repeat(() => {
        beat++
        playTone(output, { type: 'triangle', from: beat % 4 === 0 ? 87.31 : 58.27, to: 30, bendsIn: 0.15, length: 0.2, level: 0.35 })
      }, 450),
    ]
  },

  tavern: output => [
    startDrone(output, CHORD.map(frequency => ({ type: 'sine', frequency })), { filter: { type: 'lowpass', from: 2000 }, level: 0.18, fadeIn: 2 }),
  ],

  boss: output => [
    startDrone(output, [{ type: 'sawtooth', frequency: 36.71 }, { type: 'sawtooth', frequency: 37.4 }], { filter: { type: 'lowpass', from: 350 }, level: 0.35, fadeIn: 1.2 }),
  ],
}, 'off', 1.2)
