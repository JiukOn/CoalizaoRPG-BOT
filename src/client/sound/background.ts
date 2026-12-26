import { clampVolume, createOutput, setLevel, type Output, type Stop } from './audio.ts'

export type Track = (output: Output) => Stop[]

const START_VOLUME = 0.4

export function createBackground<Name extends string>(tracks: Record<Name, Track>, silence: NoInfer<Name>, fadeOut: number) {
  let current = silence
  let volume = START_VOLUME
  let isMuted = false
  let output: Output | null = null
  let stops: Stop[] = []

  const updateLevel = () => { if (output) setLevel(output, isMuted ? 0 : volume) }

  return {
    current: () => current,
    volume: () => volume,
    isMuted: () => isMuted,

    play(name: Name) {
      if (name === current || !Object.hasOwn(tracks, name)) return
      for (const stop of stops) stop(fadeOut)
      stops = []
      current = name
      if (name === silence) return
      output ??= createOutput(isMuted ? 0 : volume)
      if (output) stops = tracks[name](output)
    },

    setVolume(next: number) {
      volume = clampVolume(next)
      updateLevel()
    },

    mute(next: boolean) {
      isMuted = next
      updateLevel()
    },
  }
}
