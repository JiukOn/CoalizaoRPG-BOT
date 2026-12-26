import { useEffect, useRef } from 'react'
import { createWeatherSystem, drawWeatherParticles, updateWeatherParticles } from '@shared/utils/weatherEffects.js'
import type { Size } from '../../map/view.ts'

export default function WeatherLayer({ weather, size: { width, height } }: { weather: string, size: Size }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const particles = createWeatherSystem(weather as Parameters<typeof createWeatherSystem>[0], width, height)
    let frame = 0
    const loop = () => {
      updateWeatherParticles(particles, width, height, weather)
      ctx.clearRect(0, 0, width, height)
      drawWeatherParticles(ctx, particles, weather)
      frame = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [weather, width, height])

  return <canvas ref={canvasRef} width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}
