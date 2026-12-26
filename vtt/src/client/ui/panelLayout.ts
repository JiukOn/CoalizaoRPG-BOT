export type PanelMode = 'open' | 'min' | 'closed'

export interface Spot {
  right: number
  top: number
}

export interface PanelState {
  mode?: PanelMode
  spot?: Spot
  x?: number
  y?: number
}

export type Layout = Record<string, PanelState | undefined>

interface DockedPanel {
  id: string
  left: number
  right: number
}

export const FIRST_SPOT: Spot = { right: 16, top: 68 }

const PANEL_ROOM = 540
const COLUMN_GAP = 10
const EDGE = 60

export function closeStacked(layout: Layout): Layout {
  const taken = new Set<string>()
  return Object.fromEntries(Object.entries(layout).map(([id, panel]) => {
    if (!panel?.spot || panel.x != null || panel.mode === 'closed') return [id, panel]
    const place = `${panel.spot.right}:${panel.spot.top}`
    if (taken.has(place)) return [id, { ...panel, mode: 'closed' }]
    taken.add(place)
    return [id, panel]
  }))
}

export function readLayout(key: string): Layout {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    return saved && typeof saved === 'object' ? closeStacked(saved as Layout) : {}
  } catch {
    return {}
  }
}

export function findSpot(layout: Layout, docked: DockedPanel[], openOrder: string[], width: number): { spot: Spot, replaced?: string } {
  if (!docked.some(({ right }) => right > width - EDGE)) return { spot: FIRST_SPOT }
  const left = Math.min(...docked.map(panel => panel.left))
  if (left > PANEL_ROOM) return { spot: { right: width - left + COLUMN_GAP, top: FIRST_SPOT.top } }
  const newest = docked.toSorted((a, b) => openOrder.indexOf(a.id) - openOrder.indexOf(b.id)).at(-1)!
  return { spot: layout[newest.id]?.spot ?? FIRST_SPOT, replaced: newest.id }
}
