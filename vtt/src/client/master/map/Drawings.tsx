import { memo, useEffect, useRef } from 'react'
import { MAP_HEIGHT, MAP_WIDTH } from '../../../rules/vision.ts'
import { paintPath, paintWall, type DrawnPath, type DrawnWall } from '../../map/drawings.ts'

function Drawings({ paths, walls }: { paths: DrawnPath[], walls: DrawnWall[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
    paths.forEach(path => paintPath(ctx, path))
    walls.forEach(wall => paintWall(ctx, wall))
  }, [paths, walls])

  return <canvas ref={canvasRef} width={MAP_WIDTH} height={MAP_HEIGHT} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}

export default memo(Drawings)
