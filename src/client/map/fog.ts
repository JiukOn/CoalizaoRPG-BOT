import { MAP_HEIGHT, MAP_WIDTH, type Grid } from '../../rules/vision.ts'

export type Shade = (cell: string) => string | null

export function fogSize({ size }: Grid) {
  return { columns: Math.ceil(MAP_WIDTH / size), rows: Math.ceil(MAP_HEIGHT / size) }
}

export function shadeCells(canvas: HTMLCanvasElement, grid: Grid, shade: Shade) {
  const { columns, rows } = fogSize(grid)
  canvas.width = columns
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const color = shade(`${column},${row}`)
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(column, row, 1, 1)
    }
  }
}

export function paintFog(ctx: CanvasRenderingContext2D, fog: HTMLCanvasElement, { size, offsetX = 0, offsetY = 0 }: Grid) {
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(fog, offsetX, offsetY, fog.width * size, fog.height * size)
  ctx.restore()
}
