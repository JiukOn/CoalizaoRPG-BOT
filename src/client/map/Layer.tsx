import { useEffect, useRef } from 'react'
import type { Size, View } from './view.ts'

export type Paint = (ctx: CanvasRenderingContext2D, zoom: number) => void

interface Props {
  size: Size
  view: View
  paint: Paint
}

const SHARPEST = 2

export default function Layer({ size, view, paint }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ratio = Math.min(SHARPEST, window.devicePixelRatio || 1)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)
    ctx.translate(view.x, view.y)
    ctx.scale(view.zoom, view.zoom)
    paint(ctx, view.zoom)
  }, [size, view, paint, ratio])

  return (
    <canvas
      ref={canvasRef}
      width={Math.round(size.width * ratio)}
      height={Math.round(size.height * ratio)}
      style={{ position: 'absolute', inset: 0, width: size.width, height: size.height, pointerEvents: 'none' }}
    />
  )
}
