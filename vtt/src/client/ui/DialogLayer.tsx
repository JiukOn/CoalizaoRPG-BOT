import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  label?: string
  closeOnBackdrop?: boolean
  style?: CSSProperties
  onClose: () => void
  children: ReactNode
}

const openLayers: HTMLElement[] = []

const BACKDROP: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(18, 10, 14, 0.75)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 9999,
  padding: 16,
  outline: 'none',
}

export default function DialogLayer({ label, onClose, closeOnBackdrop = false, style, children }: Props) {
  const layerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    const layer = layerRef.current!
    const previous = document.activeElement
    openLayers.push(layer)
    if (!layer.contains(previous)) layer.focus({ preventScroll: true })

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || openLayers.at(-1) !== layer) return
      event.preventDefault()
      event.stopImmediatePropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', closeOnEscape, true)

    return () => {
      window.removeEventListener('keydown', closeOnEscape, true)
      openLayers.splice(openLayers.indexOf(layer), 1)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      ref={layerRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      style={{ ...BACKDROP, ...style }}
      onMouseDown={event => { if (closeOnBackdrop && event.target === event.currentTarget) onClose() }}
    >
      {children}
    </div>,
    document.body,
  )
}
