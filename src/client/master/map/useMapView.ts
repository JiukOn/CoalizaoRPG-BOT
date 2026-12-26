import { useCallback, useEffect, useState, type RefObject } from 'react'
import { middleOf, zoomAround, type Point, type Size, type View } from '../../map/view.ts'

const KEY = 'vtt_map_view'
const START: View = { x: 0, y: 0, zoom: 1 }
const FARTHEST = 0.15
const CLOSEST = 5

export const limitZoom = (zoom: number) => Math.max(FARTHEST, Math.min(CLOSEST, zoom))

function readView(): View {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    return Number.isFinite(saved?.zoom) && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : START
  } catch {
    return START
  }
}

export function useMapView(surfaceRef: RefObject<HTMLElement | null>) {
  const [view, setView] = useState(readView)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })

  useEffect(() => sessionStorage.setItem(KEY, JSON.stringify(view)), [view])

  const zoomAt = useCallback((point: Point, factor: number, moved: Point = { x: 0, y: 0 }) => {
    setView(current => zoomAround({ ...current, x: current.x + moved.x, y: current.y + moved.y }, point, limitZoom(current.zoom * factor)))
  }, [])

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) })
    })
    const zoomWithWheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = surface.getBoundingClientRect()
      zoomAt({ x: event.clientX - box.left, y: event.clientY - box.top }, Math.exp(-event.deltaY * 0.001))
    }
    observer.observe(surface)
    surface.addEventListener('wheel', zoomWithWheel, { passive: false })
    return () => {
      observer.disconnect()
      surface.removeEventListener('wheel', zoomWithWheel)
    }
  }, [surfaceRef, zoomAt])

  const pan = ({ x, y }: Point) => setView(current => ({ ...current, x: current.x + x, y: current.y + y }))

  const fit = (points: Point[]) => {
    const xs = points.map(({ x }) => x)
    const ys = points.map(({ y }) => y)
    const [left, top] = [Math.min(...xs), Math.min(...ys)]
    const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top]
    const zoom = limitZoom(Math.min(1, size.width / (width + 400), size.height / (height + 600)))
    setView({ zoom, x: size.width / 2 - (left + width / 2) * zoom, y: size.height / 2 - (top + height / 2) * zoom })
  }

  return {
    view,
    size,
    pan,
    fit,
    zoomAt,
    zoomBy: (factor: number) => zoomAt(middleOf(size), factor),
    zoomTo: (zoom: number) => setView(current => zoomAround(current, middleOf(size), limitZoom(zoom))),
    reset: () => setView(START),
  }
}
