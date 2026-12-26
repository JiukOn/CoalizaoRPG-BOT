import { MAP_HEIGHT, MAP_WIDTH } from './vision.ts'

export function coverMap({ width, height }: { width: number, height: number }) {
  const scale = Math.max(MAP_WIDTH / width, MAP_HEIGHT / height)
  const drawn = { width: width * scale, height: height * scale }
  return { x: (MAP_WIDTH - drawn.width) / 2, y: (MAP_HEIGHT - drawn.height) / 2, ...drawn }
}
