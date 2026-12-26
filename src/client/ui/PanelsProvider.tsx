import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { saveToStorage } from '@shared/utils/campaignStorage.js'
import { findSpot, readLayout, type Layout, type PanelState } from './panelLayout.ts'
import { PanelsContext, PHONE, type Panels } from './usePanels.ts'

const TOOLBAR_WIDTH = 84

function findDocked(id: string, layout: Layout) {
  return [...document.querySelectorAll<HTMLElement>('.panel:not(.panel-hidden)')]
    .map(panel => ({ id: panel.dataset.panel ?? '', rect: panel.getBoundingClientRect() }))
    .filter(panel => panel.id !== id && layout[panel.id]?.x == null && panel.rect.left > TOOLBAR_WIDTH)
    .map(({ id: other, rect }) => ({ id: other, left: rect.left, right: rect.right }))
}

export default function PanelsProvider({ storageKey, children }: { storageKey: string, children: ReactNode }) {
  const [layout, setLayout] = useState(() => readLayout(storageKey))
  const [mapOnly, setMapOnly] = useState(false)
  const [front, setFront] = useState<string | null>(null)
  const openOrder = useRef<string[]>([])

  useEffect(() => { saveToStorage(storageKey, layout) }, [storageKey, layout])

  useEffect(() => {
    if (!mapOnly) return
    const leave = (event: KeyboardEvent) => { if (event.key === 'Escape') setMapOnly(false) }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [mapOnly])

  useEffect(() => {
    const reset = () => setLayout({})
    window.addEventListener('vtt:reset_panels', reset)
    return () => window.removeEventListener('vtt:reset_panels', reset)
  }, [])

  const patch = useCallback((id: string, changes: PanelState) => {
    setLayout(current => ({ ...current, [id]: { ...current[id], ...changes } }))
  }, [])

  const open = useCallback((id: string) => {
    const isPhone = window.matchMedia(PHONE).matches
    const hasPlace = layout[id]?.x != null || layout[id]?.mode === 'min'
    const place = isPhone || hasPlace ? null : findSpot(layout, findDocked(id, layout), openOrder.current, window.innerWidth)
    openOrder.current = [...openOrder.current.filter(other => other !== id), id]
    setFront(id)
    setMapOnly(false)
    setLayout(current => {
      const next = Object.fromEntries(Object.entries(current).map(([other, panel]): [string, PanelState | undefined] => (
        [other, isPhone || other === place?.replaced ? { ...panel, mode: 'closed' } : panel]
      )))
      return { ...next, [id]: { ...current[id], mode: 'open', ...(place && { spot: place.spot }) } }
    })
  }, [layout])

  const panels = useMemo<Panels>(() => {
    const modeOf = (id: string) => layout[id]?.mode ?? 'closed'
    const close = (id: string) => patch(id, { mode: 'closed' })
    return {
      layout, front, mapOnly, setFront, setMapOnly, open, close, patch, modeOf,
      minimize: id => patch(id, { mode: 'min' }),
      toggle: id => (modeOf(id) === 'open' ? close(id) : open(id)),
    }
  }, [layout, front, mapOnly, open, patch])

  return <PanelsContext.Provider value={panels}>{children}</PanelsContext.Provider>
}
