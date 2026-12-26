import { useEffect, useMemo, useRef } from 'react'
import { MAP_HEIGHT, MAP_WIDTH, computeVisionCells, type Grid, type Token, type Wall } from '../../../rules/vision.ts'
import { fogSize, shadeCells } from '../../map/fog.ts'

interface Props {
  grid: Grid
  walls: Wall[]
  revealed: Set<string>
  tokens: Token[]
  isOpaque: boolean
}

const COVER = 'rgba(0, 0, 0, 0.85)'
const OPAQUE_COVER = '#1d1419'

const describeViewers = (tokens: Token[]) => JSON.stringify(tokens
  .filter(token => token.visionRadius)
  .map(({ mapX, mapY, visionRadius, visionCone, visionAngle }) => ({ mapX, mapY, visionRadius, visionCone, visionAngle })))

export default function FogCover({ grid, walls, revealed, tokens, isOpaque }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cover = isOpaque ? OPAQUE_COVER : COVER
  const viewers = describeViewers(tokens)
  const seen = useMemo(
    () => new Set((JSON.parse(viewers) as Token[]).flatMap(viewer => [...computeVisionCells(viewer, grid, walls)])),
    [viewers, grid, walls],
  )

  useEffect(() => {
    if (canvasRef.current) shadeCells(canvasRef.current, grid, cell => (revealed.has(cell) || seen.has(cell) ? null : cover))
  }, [grid, revealed, seen, cover])

  const { columns, rows } = fogSize(grid)
  return (
    <div style={{ position: 'absolute', inset: 0, width: MAP_WIDTH, height: MAP_HEIGHT, overflow: 'hidden', pointerEvents: 'none' }}>
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          left: grid.offsetX ?? 0,
          top: grid.offsetY ?? 0,
          width: columns * grid.size,
          height: rows * grid.size,
          imageRendering: 'pixelated',
        }}
      />
    </div>
  )
}
