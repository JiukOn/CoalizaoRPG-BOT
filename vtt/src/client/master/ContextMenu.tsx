import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Point } from '../map/view.ts'

export interface MenuOption {
  label: string
  isDanger?: boolean
  action: () => void
}

interface Props {
  position: Point
  options: MenuOption[]
  onClose: () => void
}

const MARGIN = 8

export default function ContextMenu({ position, options, onClose }: Props) {
  const menuRef = useRef<HTMLUListElement>(null)
  const [place, setPlace] = useState(position)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const { width, height } = menu.getBoundingClientRect()
    setPlace({
      x: Math.max(MARGIN, Math.min(position.x, window.innerWidth - width - MARGIN)),
      y: Math.max(MARGIN, Math.min(position.y, window.innerHeight - height - MARGIN)),
    })
    menu.querySelector('button')?.focus()
  }, [position])

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) onClose() }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [onClose])

  return createPortal(
    <ul ref={menuRef} className="context-menu" style={{ left: place.x, top: place.y }}>
      {options.map(({ label, isDanger, action }) => (
        <li key={label}><button type="button" className={`context-menu-item ${isDanger ? 'danger' : ''}`} onClick={() => { onClose(); action() }}>{label}</button></li>
      ))}
    </ul>,
    document.body,
  )
}
