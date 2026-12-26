import { saveToStorage } from '../storage.ts'
import { clampVolume, createNoise, createOutput, playNoise, playTone, setLevel, type Output } from './audio.ts'

export type Sound = 'dice_roll' | 'turn_alert' | 'combat_hit' | 'combat_miss' | 'notification'

interface Preferences {
  volume: number
  muted: boolean
}

const STORAGE_KEY = 'vtt_sfx_prefs'

const SOUNDS: Record<Sound, (output: Output) => void> = {
  dice_roll(output) {
    const noise = createNoise(output, 0.05)
    const impacts = 3 + Math.floor(Math.random() * 2)
    let after = 0
    for (let impact = 0; impact < impacts; impact++) {
      playNoise(output, noise, { filter: { type: 'bandpass', from: 800 + Math.random() * 400 }, after, length: 0.05, level: 0.5 })
      playTone(output, { from: 100 + Math.random() * 50, to: 40, after, length: 0.05, level: 0.6 })
      after += 0.05 + Math.random() * 0.05
    }
  },
  combat_hit(output) {
    playTone(output, { from: 150, to: 40, bendsIn: 0.1, length: 0.2, level: 1 })
    playNoise(output, createNoise(output, 0.15), { filter: { type: 'lowpass', from: 2000 }, length: 0.15, level: 0.8 })
  },
  combat_miss(output) {
    playNoise(output, createNoise(output, 0.3), { filter: { type: 'bandpass', from: 800, to: 200, q: 2 }, attack: 0.1, length: 0.3, level: 0.5 })
  },
  turn_alert(output) {
    playTone(output, { from: 587.33, attack: 0.05, length: 0.6, level: 0.5 })
    playTone(output, { from: 880, after: 0.15, attack: 0.05, length: 0.8, level: 0.5 })
  },
  notification(output) {
    playTone(output, { from: 659.25, attack: 0.03, length: 0.4, level: 0.5 })
  },
}

function readPreferences(): Preferences {
  try {
    const { volume, muted } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Preferences>
    return { volume: typeof volume === 'number' ? volume : 0.5, muted: muted === true }
  } catch {
    return { volume: 0.5, muted: false }
  }
}

let preferences = readPreferences()
let output: Output | null = null

function change(changes: Partial<Preferences>) {
  preferences = { ...preferences, ...changes }
  saveToStorage(STORAGE_KEY, preferences)
  if (output) setLevel(output, preferences.volume)
}

export const getEffectsVolume = () => preferences.volume
export const setEffectsVolume = (volume: number) => change({ volume: clampVolume(volume) })
export const areEffectsMuted = () => preferences.muted
export const muteEffects = (muted: boolean) => change({ muted })

export function playSound(name: Sound) {
  if (preferences.muted) return
  output ??= createOutput(preferences.volume)
  if (output) SOUNDS[name](output)
}
