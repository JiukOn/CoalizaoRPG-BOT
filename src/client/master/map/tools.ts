import type { DrawnWall } from '../../map/drawings.ts'
import type { AreaTemplate } from './Intent.tsx'

export type WallKind = 'wall' | 'door' | 'window' | 'cliff'
export type Tool = 'select' | 'pan' | 'ping' | 'measure' | 'draw' | 'erase' | 'marker' | 'text' | 'aoe' | 'fog_reveal' | 'fog_hide' | WallKind

export interface ToolSettings {
  tool: Tool
  snaps: boolean
  drawColor: string
  drawSize: number
  brush: number
  area: Pick<AreaTemplate, 'shape' | 'radiusMeters' | 'color'>
}

export type ChangeSettings = (changes: Partial<ToolSettings>) => void

export const START_SETTINGS: ToolSettings = {
  tool: 'select',
  snaps: true,
  drawColor: '#FF4444',
  drawSize: 4,
  brush: 1,
  area: { shape: 'circle', radiusMeters: 6, color: '#e4573d' },
}

export const WALL_LOOKS: Record<WallKind, Partial<DrawnWall>> = {
  wall: { color: '#dcb765', width: 3 },
  door: { color: '#CD853F', width: 4, isDoor: true, doorState: 'closed' },
  window: { color: '#7cc2ab', width: 3.5, isWindow: true, wallType: 'window' },
  cliff: { color: '#b98ba6', width: 4, isOneWay: true, wallType: 'cliff' },
}

export const isWallTool = (tool: Tool): tool is WallKind => tool in WALL_LOOKS
export const isFogTool = (tool: Tool) => tool === 'fog_reveal' || tool === 'fog_hide'

export const CURSORS: Partial<Record<Tool, string>> = { pan: 'grab', erase: 'cell', text: 'text', select: 'default' }
