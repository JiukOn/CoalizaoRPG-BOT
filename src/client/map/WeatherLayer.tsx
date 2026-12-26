import { useEffect, useRef } from 'react'
import type { Size } from './view.ts'
import { createParticles, drawParticles, isWeather, moveParticles } from './weather.ts'

export default function WeatherLayer({ weather, size: { width, height } }: { weather: string, size: Size }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx || !isWeather(weather)) return
    const area = { width, height }
    const particles = createParticles(weather, area)
    let frame = 0
    const loop = () => {
      moveParticles(particles, weather, area)
      ctx.clearRect(0, 0, width, height)
      drawParticles(ctx, particles, weather)
      frame = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [weather, width, height])

  return <canvas ref={canvasRef} width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}
