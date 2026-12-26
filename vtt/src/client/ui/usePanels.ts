import { createContext, useContext, useEffect, useState } from 'react'
import type { Layout, PanelMode, PanelState } from './panelLayout.ts'

export interface Panels {
  layout: Layout
  front: string | null
  mapOnly: boolean
  setFront: (id: string) => void
  setMapOnly: (isBare: boolean) => void
  open: (id: string) => void
  close: (id: string) => void
  minimize: (id: string) => void
  toggle: (id: string) => void
  patch: (id: string, changes: PanelState) => void
  modeOf: (id: string) => PanelMode
}

export const PHONE = '(max-width: 760px)'

export const PanelsContext = createContext<Panels | null>(null)

export function usePanels(): Panels {
  const panels = useContext(PanelsContext)
  if (!panels) throw new Error('usePanels precisa estar dentro de PanelsProvider')
  return panels
}

export function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia(PHONE).matches)
  useEffect(() => {
    const query = window.matchMedia(PHONE)
    const follow = () => setIsPhone(query.matches)
    query.addEventListener('change', follow)
    return () => query.removeEventListener('change', follow)
  }, [])
  return isPhone
}
