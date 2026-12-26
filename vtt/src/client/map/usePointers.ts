import { useRef, type PointerEvent } from 'react'
import type { Point } from './view.ts'

interface Gestures {
  onPress: (point: Point, event: PointerEvent<HTMLElement>) => void
  onDrag: (point: Point, moved: Point) => void
  onRelease: (point: Point) => void
  onCancel: () => void
  onPinch: (middle: Point, moved: Point, factor: number) => void
  onSignal: (point: Point) => void
  onHold?: (point: Point) => void
}

const HOLD_MS = 500
const STEADY_PX = 8
const MIDDLE_BUTTON = 1

const between = (a: Point, b: Point) => ({
  middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
})

export function usePointers({ onPress, onDrag, onRelease, onCancel, onPinch, onSignal, onHold = onSignal }: Gestures) {
  const pointers = useRef(new Map<number, Point>())
  const start = useRef<Point>({ x: 0, y: 0 })
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const locate = (event: PointerEvent<HTMLElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  const stopHolding = () => clearTimeout(holdTimer.current)

  const drop = (event: PointerEvent<HTMLElement>) => {
    stopHolding()
    return pointers.current.delete(event.pointerId) && pointers.current.size === 0
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const point = locate(event)
      if (event.button === MIDDLE_BUTTON) {
        event.preventDefault()
        onSignal(point)
        return
      }
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      pointers.current.set(event.pointerId, point)
      stopHolding()
      if (pointers.current.size > 1) {
        onCancel()
        return
      }
      start.current = point
      onPress(point, event)
      if (event.pointerType === 'mouse') return
      holdTimer.current = setTimeout(() => {
        pointers.current.clear()
        onCancel()
        onHold(point)
      }, HOLD_MS)
    },

    onPointerMove(event: PointerEvent<HTMLElement>) {
      const before = pointers.current.get(event.pointerId)
      if (!before) return
      const point = locate(event)
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1]
      pointers.current.set(event.pointerId, point)
      if (Math.hypot(point.x - start.current.x, point.y - start.current.y) > STEADY_PX) stopHolding()
      if (!other) {
        onDrag(point, { x: point.x - before.x, y: point.y - before.y })
        return
      }
      const last = between(before, other)
      const next = between(point, other)
      onPinch(next.middle, { x: next.middle.x - last.middle.x, y: next.middle.y - last.middle.y }, next.distance / last.distance)
    },

    onPointerUp(event: PointerEvent<HTMLElement>) {
      const point = locate(event)
      if (drop(event)) onRelease(point)
    },

    onPointerCancel(event: PointerEvent<HTMLElement>) {
      drop(event)
      onCancel()
    },
  }
}
