/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Glyph } from '../icons/index.jsx'

const PanelsContext = createContext(null)
const PHONE = '(max-width: 760px)'

function readLayout(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

export function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches)
  useEffect(() => {
    const query = window.matchMedia(PHONE)
    const onChange = () => setPhone(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return phone
}

function findFreeSpot(id) {
  const rects = [...document.querySelectorAll('.panel:not(.panel-hidden)')]
    .filter(panel => panel.dataset.panel !== id)
    .map(panel => panel.getBoundingClientRect())
    .filter(rect => rect.right > window.innerWidth - 60 || rect.left > window.innerWidth / 2)
  if (rects.length === 0) return { right: 16, top: 68 }
  const left = Math.min(...rects.map(rect => rect.left))
  return left > 540 ? { right: window.innerWidth - left + 10, top: 68 } : { right: 40, top: 112 }
}

export function PanelsProvider({ storageKey, children }) {
  const [layout, setLayout] = useState(() => readLayout(storageKey))
  const [mapOnly, setMapOnly] = useState(false)
  const [front, setFront] = useState(null)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout))
    } catch { /* ignore */ }
  }, [storageKey, layout])

  useEffect(() => {
    if (!mapOnly) return
    const onKey = (e) => { if (e.key === 'Escape') setMapOnly(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mapOnly])

  useEffect(() => {
    const onReset = () => setLayout({})
    window.addEventListener('vtt:reset_panels', onReset)
    return () => window.removeEventListener('vtt:reset_panels', onReset)
  }, [])

  const patch = useCallback((id, changes) => {
    setLayout(prev => ({ ...prev, [id]: { ...prev[id], ...changes } }))
  }, [])

  const open = useCallback((id) => {
    const phone = window.matchMedia(PHONE).matches
    const spot = phone ? null : findFreeSpot(id)
    setFront(id)
    setMapOnly(false)
    setLayout(prev => {
      const next = { ...prev }
      if (phone) Object.keys(next).forEach(key => { next[key] = { ...next[key], mode: 'closed' } })
      next[id] = { ...prev[id], mode: 'open', ...(spot && prev[id]?.mode !== 'min' ? { spot } : {}) }
      return next
    })
  }, [])

  const close = useCallback((id) => patch(id, { mode: 'closed' }), [patch])
  const minimize = useCallback((id) => patch(id, { mode: 'min' }), [patch])
  const toggle = useCallback((id) => {
    if (layout[id]?.mode === 'open') close(id)
    else open(id)
  }, [layout, open, close])

  const value = useMemo(() => ({
    layout, front, setFront, mapOnly, setMapOnly, open, close, minimize, toggle, patch,
    modeOf: (id) => layout[id]?.mode || 'closed',
  }), [layout, front, mapOnly, open, close, minimize, toggle, patch])

  return <PanelsContext.Provider value={value}>{children}</PanelsContext.Provider>
}

export function usePanels() {
  const ctx = useContext(PanelsContext)
  if (!ctx) throw new Error('usePanels must be used within PanelsProvider')
  return ctx
}

export function Panel({ id, title, icon, width = 380, height, side = 'right', keepMounted = false, children }) {
  const { layout, front, setFront, mapOnly, open, close, minimize, patch, modeOf } = usePanels()
  const phone = useIsPhone()
  const ref = useRef(null)
  const drag = useRef(null)
  const mode = modeOf(id)
  const hidden = mode === 'closed' || mapOnly

  if (hidden && !keepMounted) return null

  const { x, y, spot } = layout[id] || {}
  const placed = !phone && x != null
  const position = phone ? undefined : placed
    ? {
        left: `clamp(0px, ${x}px, calc(100vw - 120px))`,
        top: `clamp(0px, ${y}px, calc(100vh - 60px))`,
        maxHeight: `calc(100vh - ${Math.max(0, y)}px - 12px)`,
      }
    : side === 'left' ? { left: 84, top: 68 } : { right: spot?.right ?? 16, top: spot?.top ?? 68 }

  const onPointerDown = (e) => {
    setFront(id)
    if (phone || e.target.closest('button')) return
    const rect = ref.current.getBoundingClientRect()
    drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e) => {
    if (!drag.current) return
    patch(id, {
      x: Math.max(0, Math.min(window.innerWidth - 120, e.clientX - drag.current.dx)),
      y: Math.max(0, Math.min(window.innerHeight - 60, e.clientY - drag.current.dy)),
    })
  }
  const onPointerUp = () => { drag.current = null }

  return (
    <section
      ref={ref}
      className={`panel ${mode === 'min' ? 'panel-min' : ''} ${hidden ? 'panel-hidden' : ''}`}
      aria-label={title}
      data-panel={id}
      style={{
        ...position,
        ...(phone ? null : { width, height: mode === 'min' ? undefined : height }),
        zIndex: front === id ? 111 : 110,
        display: hidden ? 'none' : undefined,
      }}
    >
      <header
        className="panel-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Glyph name={icon} size={22} />
        <h2>{title}</h2>
        <button
          className="btn btn-ghost btn-icon"
          onClick={() => (mode === 'min' ? open(id) : minimize(id))}
          aria-label={mode === 'min' ? `Expandir ${title}` : `Minimizar ${title}`}
          title={mode === 'min' ? 'Expandir' : 'Minimizar'}
        >
          <Glyph name={mode === 'min' ? 'acima' : 'min'} size={18} />
        </button>
        <button
          className="btn btn-ghost btn-icon"
          onClick={() => close(id)}
          aria-label={`Fechar ${title}`}
          title="Fechar"
        >
          <Glyph name="fechar" size={18} />
        </button>
      </header>
      <div className="panel-body" style={mode === 'min' ? { display: 'none' } : undefined}>{children}</div>
    </section>
  )
}

export function DockButton({ id, icon, label, badge }) {
  const { modeOf, toggle } = usePanels()
  const mode = modeOf(id)
  return (
    <button
      className={`dock-button ${mode !== 'closed' ? 'is-on' : ''}`}
      aria-pressed={mode === 'open'}
      onClick={() => toggle(id)}
    >
      <Glyph name={icon} size={22} />
      <span>{label}</span>
      {badge > 0 && <b className="dock-badge">{badge > 99 ? '99+' : badge}</b>}
    </button>
  )
}
