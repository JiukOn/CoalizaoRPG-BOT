import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const openLayers = []

const BACKDROP = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(18, 10, 14, 0.75)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 9999,
  padding: 16,
}

/** @param {any} props */
export default function DialogLayer({ label, onClose, closeOnBackdrop = false, style, children }) {
  const layerRef = useRef(null)
  const closeRef = useRef(onClose)

  useEffect(() => { closeRef.current = onClose })

  useEffect(() => {
    const layer = layerRef.current
    const previous = document.activeElement
    openLayers.push(layer)
    if (!layer.contains(previous)) layer.focus({ preventScroll: true })

    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || openLayers.at(-1) !== layer) return
      event.preventDefault()
      event.stopImmediatePropagation()
      closeRef.current?.()
    }
    window.addEventListener('keydown', onKeyDown, true)

    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      openLayers.splice(openLayers.indexOf(layer), 1)
      if (previous?.isConnected) previous.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      ref={layerRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      style={{ ...BACKDROP, outline: 'none', ...style }}
      onMouseDown={event => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose?.()
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
