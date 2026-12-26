export interface Output {
  ctx: AudioContext
  gain: GainNode
}

interface Tone {
  type?: OscillatorType
  from: number
  to?: number
  bendsIn?: number
  after?: number
  attack?: number
  length: number
  level: number
}

interface Filter {
  type: BiquadFilterType
  from: number
  to?: number
  q?: number
}

interface Burst {
  filter: Filter
  after?: number
  attack?: number
  length: number
  level: number
}

interface Loop {
  filter: Filter
  level: number
  fadeIn?: number
}

export type Stop = (fadeOut?: number) => void

const SILENCE = 0.0001

let context: AudioContext | null = null

function wake() {
  if (context?.state === 'suspended') context.resume().catch(() => {})
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', wake, { passive: true })
  window.addEventListener('keydown', wake, { passive: true })
}

export function createOutput(volume: number): Output | null {
  if (typeof AudioContext === 'undefined') return null
  context ??= new AudioContext()
  wake()
  const gain = context.createGain()
  gain.gain.value = volume
  gain.connect(context.destination)
  return { ctx: context, gain }
}

export function setLevel({ ctx, gain }: Output, level: number) {
  gain.gain.setTargetAtTime(level, ctx.currentTime, 0.1)
}

export const clampVolume = (volume: number) => Math.max(0, Math.min(1, volume))

function createEnvelope({ ctx, gain }: Output, { level, attack = 0, length }: Pick<Tone, 'level' | 'attack' | 'length'>, start: number) {
  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(attack > 0 ? SILENCE : level, start)
  if (attack > 0) envelope.gain.linearRampToValueAtTime(level, start + attack)
  envelope.gain.exponentialRampToValueAtTime(SILENCE, start + length)
  envelope.connect(gain)
  return envelope
}

function createFilter({ ctx }: Output, { type, from, to, q = 1 }: Filter, start: number, length = 0) {
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, start)
  if (to !== undefined) filter.frequency.exponentialRampToValueAtTime(to, start + length)
  return filter
}

export function playTone(output: Output, { type = 'sine', from, to, after = 0, bendsIn, ...shape }: Tone) {
  const start = output.ctx.currentTime + after
  const oscillator = output.ctx.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(from, start)
  if (to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(to, start + (bendsIn ?? shape.length))
  oscillator.connect(createEnvelope(output, shape, start))
  oscillator.start(start)
  oscillator.stop(start + shape.length)
}

export function createNoise({ ctx }: Output, seconds: number, isSoft = false): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  let last = 0
  for (let index = 0; index < samples.length; index++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    samples[index] = isSoft ? last * 3.5 : white
  }
  return buffer
}

export function playNoise(output: Output, noise: AudioBuffer, { filter, after = 0, ...shape }: Burst) {
  const start = output.ctx.currentTime + after
  const source = output.ctx.createBufferSource()
  source.buffer = noise
  source.connect(createFilter(output, filter, start, shape.length)).connect(createEnvelope(output, shape, start))
  source.start(start)
  source.stop(start + shape.length)
}

function startLoop(output: Output, sources: AudioScheduledSourceNode[], { filter, level, fadeIn = 0 }: Loop): Stop {
  const { ctx, gain } = output
  const start = ctx.currentTime
  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(fadeIn > 0 ? SILENCE : level, start)
  if (fadeIn > 0) envelope.gain.exponentialRampToValueAtTime(level, start + fadeIn)
  const entry = createFilter(output, filter, start)
  entry.connect(envelope)
  envelope.connect(gain)
  for (const source of sources) {
    source.connect(entry)
    source.start(start)
  }
  return (fadeOut = 0) => {
    const end = ctx.currentTime
    envelope.gain.cancelScheduledValues(end)
    envelope.gain.setTargetAtTime(0, end, fadeOut / 4 || 0.01)
    for (const source of sources) source.stop(end + fadeOut + 0.1)
  }
}

export function startDrone(output: Output, voices: { type: OscillatorType, frequency: number }[], loop: Loop): Stop {
  return startLoop(output, voices.map(({ type, frequency }) => {
    const oscillator = output.ctx.createOscillator()
    oscillator.type = type
    oscillator.frequency.value = frequency
    return oscillator
  }), loop)
}

export function startNoise(output: Output, seconds: number, loop: Loop): Stop {
  const source = output.ctx.createBufferSource()
  source.buffer = createNoise(output, seconds, true)
  source.loop = true
  return startLoop(output, [source], loop)
}

export function repeat(play: () => void, everyMs: number): Stop {
  const timer = setInterval(play, everyMs)
  return () => clearInterval(timer)
}
