import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Glyph } from './Glyph.tsx'
import { FIRST_SPOT, type PanelState } from './panelLayout.ts'
import { useIsPhone, usePanels } from './usePanels.ts'

interface Props {
  id: string
  title: string
  icon: string
  width?: number
  height?: number
  keepMounted?: boolean
  children?: ReactNode
}

const VISIBLE_WIDTH = 120
const VISIBLE_HEIGHT = 60

const between = (value: number, most: number) => Math.max(0, Math.min(most, value))

function placeOf({ x, y = 0, spot = FIRST_SPOT }: PanelState): CSSProperties {
  if (x == null) return spot
  return {
    left: `clamp(0px, ${x}px, calc(100vw - ${VISIBLE_WIDTH}px))`,
    top: `clamp(0px, ${y}px, calc(100vh - ${VISIBLE_HEIGHT}px))`,
    maxHeight: `calc(100vh - ${Math.max(0, y)}px - 12px)`,
  }
}

export default function Panel({ id, title, icon, width = 380, height, keepMounted = false, children }: Props) {
  const { layout, front, setFront, mapOnly, open, close, minimize, patch, modeOf } = usePanels()
  const isPhone = useIsPhone()
  const panelRef = useRef<HTMLElement>(null)
  const grip = useRef<{ x: number, y: number } | null>(null)
  const mode = modeOf(id)
  const isMinimized = mode === 'min'
  const isHidden = mode === 'closed' || mapOnly

  if (isHidden && !keepMounted) return null

  const grab = (event: PointerEvent<HTMLElement>) => {
    setFront(id)
    if (isPhone || !panelRef.current || (event.target as Element).closest('button')) return
    const { left, top } = panelRef.current.getBoundingClientRect()
    grip.current = { x: event.clientX - left, y: event.clientY - top }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const drag = (event: PointerEvent) => {
    if (!grip.current) return
    patch(id, {
      x: between(event.clientX - grip.current.x, window.innerWidth - VISIBLE_WIDTH),
      y: between(event.clientY - grip.current.y, window.innerHeight - VISIBLE_HEIGHT),
    })
  }

  const drop = () => { grip.current = null }

  return (
    <section
      ref={panelRef}
      className={`panel ${isMinimized ? 'panel-min' : ''} ${isHidden ? 'panel-hidden' : ''}`}
      aria-label={title}
      data-panel={id}
      style={{
        ...(!isPhone && { ...placeOf(layout[id] ?? {}), width, height: isMinimized ? undefined : height }),
        zIndex: front === id ? 111 : 110,
        display: isHidden ? 'none' : undefined,
      }}
    >
      <header className="panel-head" onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
        <Glyph name={icon} size={22} />
        <h2>{title}</h2>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => (isMinimized ? open(id) : minimize(id))}
          aria-label={`${isMinimized ? 'Expandir' : 'Minimizar'} ${title}`}
          title={isMinimized ? 'Expandir' : 'Minimizar'}
        >
          <Glyph name={isMinimized ? 'acima' : 'min'} size={18} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => close(id)} aria-label={`Fechar ${title}`} title="Fechar"><Glyph name="fechar" size={18} /></button>
      </header>
      <div className="panel-body" style={isMinimized ? { display: 'none' } : undefined}>{children}</div>
    </section>
  )
}
