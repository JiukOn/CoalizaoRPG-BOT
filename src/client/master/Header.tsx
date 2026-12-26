import { useEffect, useState } from 'react'
import { usePanels } from '@shared/components/Panels.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { useServer } from './connection/useServer.ts'
import Menu from './Menu.tsx'
import { getTab, type TabId } from './tabs.ts'
import type { MapBeing } from './map/useMapTools.ts'
import type { UpdateBeing } from './table/being.ts'
import ToolWindow, { type Tool } from './ToolWindow.tsx'
import type { Dialogue } from '../dialogue.ts'
import { QUESTS_KEY, readList } from './story/stored.ts'

interface Props {
  tab: TabId
  beings: MapBeing[]
  onTab: (tab: TabId) => void
  onTelly: () => void
  onSlotReady: (slot: HTMLElement | null) => void
  onUpdate: UpdateBeing
  onAdd: (record: object) => void
  onSpeak: (dialogue: Dialogue) => void
}

export default function Header({ tab, beings, onTab, onTelly, onSlotReady, onUpdate, onAdd, onSpeak }: Props) {
  const { isOnline, broadcast } = useServer()
  const { setMapOnly } = usePanels()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [tool, setTool] = useState<Tool | null>(null)

  useEffect(() => {
    const quests = readList(QUESTS_KEY)
    if (isOnline && quests.length > 0) broadcast('quest_update', { quests })
  }, [isOnline, broadcast])

  return (
    <>
      <header className="header">
        <div className="plate">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setIsMenuOpen(true)} aria-label="Abrir menu" aria-expanded={isMenuOpen} title="Menu"><Glyph name="menu" size={24} /></button>
          <span className="header-title">{getTab(tab).label}</span>
          <div className="header-slot" ref={onSlotReady} />
        </div>
        <span className="header-spacer" />
        <div className="plate">
          <button type="button" className="btn btn-ghost icon-text" onClick={() => setTool('invitation')} aria-label="Convidar jogadores" title={isOnline ? 'Mesa aberta' : 'Mesa fechada'}>
            <Glyph name={isOnline ? 'rede' : 'semRede'} size={20} color={isOnline ? 'var(--hero)' : 'var(--color-danger)'} />
            <span className="label">Convidar</span>
          </button>
          {tab === 'mapa' && (
            <button type="button" className="btn btn-ghost icon-text" onClick={() => setMapOnly(true)} aria-label="Mostrar só o mapa">
              <Glyph name="ampliar" size={20} />
              <span className="label">Só o mapa</span>
            </button>
          )}
        </div>
      </header>
      {isMenuOpen && <Menu tab={tab} onTab={onTab} onTelly={onTelly} onTool={setTool} onClose={() => setIsMenuOpen(false)} />}
      {tool && <ToolWindow tool={tool} beings={beings} onUpdate={onUpdate} onAdd={onAdd} onSpeak={onSpeak} onClose={() => setTool(null)} />}
    </>
  )
}
