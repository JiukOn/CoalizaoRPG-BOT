import { useEffect, useRef } from 'react'
import { paintDot, paintRing } from '../../map/marks.ts'
import type { Point, Size, View } from '../../map/view.ts'

export interface Ping extends Point {
  color?: string
  author?: string
  startTime: number
}

interface Props {
  pings: Ping[]
  size: Size
  view: View
  onFinish: () => void
}

const LIFETIME_MS = 2500

function paintPing(ctx: CanvasRenderingContext2D, { x, y, color = '#7cc2ab', author }: Ping, progress: number) {
  const radius = 10 + progress * 40
  ctx.globalAlpha = 1 - progress
  paintDot(ctx, { x, y }, 4, color)
  paintRing(ctx, { x, y }, radius, color, 2)
  if (author && progress < 0.7) {
    ctx.fillStyle = color
    ctx.font = '700 13px "Alegreya Sans", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(author, x, y + radius * 1.5 + 14)
  }
  ctx.globalAlpha *= 0.4
  paintRing(ctx, { x, y }, radius * 1.5, color, 1.5)
}

export default function PingLayer({ pings, size, view, onFinish }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef(view)
  useEffect(() => { viewRef.current = view }, [view])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    let frame = 0
    const loop = () => {
      const now = Date.now()
      const active = pings.filter(ping => now - ping.startTime < LIFETIME_MS)
      ctx.clearRect(0, 0, size.width, size.height)
      if (!active.length) return onFinish()
      const { x, y, zoom } = viewRef.current
      for (const ping of active) {
        const place = { x: ping.x * zoom + x, y: ping.y * zoom + y }
        paintPing(ctx, { ...ping, ...place }, Math.max(0, now - ping.startTime) / LIFETIME_MS)
      }
      ctx.globalAlpha = 1
      frame = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [pings, size, onFinish])

  return <canvas ref={canvasRef} width={size.width} height={size.height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}
