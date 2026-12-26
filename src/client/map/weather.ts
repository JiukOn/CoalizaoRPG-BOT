export type Weather = 'rain' | 'acid_rain' | 'snow' | 'embers' | 'fog'

export interface Particle {
  x: number
  y: number
  speedX: number
  speedY: number
  size: number
  opacity: number
  length: number
  swing: number
}

interface Area {
  width: number
  height: number
}

interface Kind {
  count: number
  rises?: boolean
  create: () => Omit<Particle, 'x' | 'y' | 'length' | 'swing'> & { length?: number }
  draw: (ctx: CanvasRenderingContext2D, particle: Particle) => void
}

const MARGIN = 20
const EMBER_FADE = 0.003
const SWING_STEP = 0.035

const between = (least: number, most: number) => least + Math.random() * (most - least)

function drawDrop(color: string) {
  return (ctx: CanvasRenderingContext2D, { x, y, speedX, size, length }: Particle) => {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + speedX * 1.5, y + length)
    ctx.stroke()
  }
}

function fillCircle(ctx: CanvasRenderingContext2D, { x, y, size }: Particle, fill: string | CanvasGradient) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, size, 0, Math.PI * 2)
  ctx.fill()
}

const KINDS: Record<Weather, Kind> = {
  rain: {
    count: 120,
    create: () => ({ speedX: between(-3, -1), speedY: between(12, 20), length: between(14, 24), opacity: 1, size: 1.2 }),
    draw: drawDrop('rgba(186, 230, 253, 0.6)'),
  },
  acid_rain: {
    count: 120,
    create: () => ({ speedX: between(-4, -2), speedY: between(14, 20), length: between(16, 24), opacity: 1, size: 1.4 }),
    draw: drawDrop('rgba(163, 230, 53, 0.7)'),
  },
  snow: {
    count: 80,
    create: () => ({ speedX: between(-0.5, 0.5), speedY: between(1.5, 3.5), size: between(1.5, 4.5), opacity: 1 }),
    draw: (ctx, flake) => fillCircle(ctx, flake, 'rgba(255, 255, 255, 0.85)'),
  },
  embers: {
    count: 80,
    rises: true,
    create: () => ({ speedX: between(-1, 1), speedY: between(-4, -1.5), size: between(1.5, 4), opacity: between(0.5, 1) }),
    draw: (ctx, ember) => {
      ctx.shadowColor = 'rgb(249, 115, 22)'
      ctx.shadowBlur = 6
      fillCircle(ctx, ember, `rgba(249, 115, 22, ${ember.opacity})`)
    },
  },
  fog: {
    count: 80,
    create: () => ({ speedX: between(0.3, 0.8), speedY: between(0.05, 0.15), size: between(60, 160), opacity: between(0.08, 0.2) }),
    draw: (ctx, cloud) => {
      const { x, y, size, opacity } = cloud
      const mist = ctx.createRadialGradient(x, y, 0, x, y, size)
      mist.addColorStop(0, `rgba(203, 213, 225, ${opacity})`)
      mist.addColorStop(1, 'rgba(203, 213, 225, 0)')
      fillCircle(ctx, cloud, mist)
    },
  },
}

export const isWeather = (name: string): name is Weather => Object.hasOwn(KINDS, name)

function createParticle({ create }: Kind, { width }: Area, y: number): Particle {
  return { length: 0, ...create(), x: Math.random() * width, y, swing: Math.random() * Math.PI * 2 }
}

export function createParticles(weather: Weather, area: Area): Particle[] {
  const kind = KINDS[weather]
  return Array.from({ length: kind.count }, () => createParticle(kind, area, Math.random() * area.height))
}

function isGone({ x, y, opacity }: Particle, { width, height }: Area, rises: boolean | undefined) {
  if (rises) return y < -MARGIN || opacity <= 0
  return y > height + MARGIN || x < -MARGIN || x > width + MARGIN
}

export function moveParticles(particles: Particle[], weather: Weather, area: Area) {
  const kind = KINDS[weather]
  for (const particle of particles) {
    particle.x += particle.speedX
    particle.y += particle.speedY
    if (weather === 'snow') {
      particle.swing += SWING_STEP
      particle.x += Math.sin(particle.swing) * 0.8
    }
    if (weather === 'embers') particle.opacity -= EMBER_FADE
    if (isGone(particle, area, kind.rises)) Object.assign(particle, createParticle(kind, area, kind.rises ? area.height + 10 : -10))
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], weather: Weather) {
  ctx.save()
  for (const particle of particles) KINDS[weather].draw(ctx, particle)
  ctx.restore()
}
