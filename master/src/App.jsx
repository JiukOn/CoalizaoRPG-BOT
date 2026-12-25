import { useState, useEffect, useCallback, useRef } from 'react'
import Header from './components/layout/Header.jsx'
import Sidebar from './components/layout/Sidebar.jsx'
import MainContent from './components/layout/MainContent.jsx'
import MesaDock from './components/layout/MesaDock.jsx'
import { usePanels } from '@shared/components/Panels.jsx'
import DetailPanel from './components/layout/DetailPanel.jsx'
import ContextMenu from './components/ui/ContextMenu.jsx'
import ErrorBoundary from '@shared/components/ErrorBoundary.jsx'
import NpcSpotlightOverlay from '@shared/components/NpcSpotlightOverlay.jsx'

import NpcGenerator from '@client/master/NpcGenerator.tsx'
import Modal from './components/common/Modal.jsx'
import CharacterForm from './components/characters/CharacterForm.jsx'

import { useLocalStorage } from './hooks/index.js'
import { useServer } from './context/ServerContext.jsx'
import { WS_STATUS } from './hooks/useWebSocket.js'
import { db } from '@services/database.js'
import { getEntityKind, isSameRecord, KIND_TABLES } from '@rules/entity.ts'
import { toTableEntity } from '@shared/utils/tableEntity.js'
import { clearNearDeathOnHeal } from '@rules/nearDeath.ts'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { logCombat, logDice } from './services/telemetry.js'
import EntityForm from './components/entities/EntityForm.jsx'

// Pages
import MapPage          from './pages/MapPage.jsx'
import CharactersPage   from './pages/CharactersPage.jsx'
import NPCsPage         from './pages/NPCsPage.jsx'
import BestiaryPage     from './pages/BestiaryPage.jsx'
import AbilitiesPage    from './pages/AbilitiesPage.jsx'
import ItemsPage        from './pages/ItemsPage.jsx'
import CampaignPage     from './pages/CampaignPage.jsx'
import ServerPage       from './pages/ServerPage.jsx'
import DomainPage      from './pages/DomainPage.jsx'
import TvDisplayPage    from './pages/TvDisplayPage.jsx'
import SessionAnalyticsPage from './pages/SessionAnalyticsPage.jsx'

const TABS = [
  { id: 'mapa',        label: 'Mapa',        icon: 'mapa' },
  { id: 'personagens', label: 'Personagens', icon: 'pessoa' },
  { id: 'npcs',        label: 'NPCs',        icon: 'grupo' },
  { id: 'bestiario',   label: 'Bestiário',   icon: 'bestiario' },
  { id: 'habilidades', label: 'Habilidades', icon: 'magia' },
  { id: 'itens',       label: 'Itens',       icon: 'mochila' },
  { id: 'campanha',    label: 'Campanha',    icon: 'campanha' },
  { id: 'dominios',    label: 'Domínios',    icon: 'castelo' },
  { id: 'metricas',    label: 'Métricas',    icon: 'metricas' },
  { id: 'servidor',    label: 'Servidor',    icon: 'servidor' },
]

async function loadItemsById() {
  try {
    return new Map((await db.items.toArray()).map(item => [item.id, item]))
  } catch {
    return new Map()
  }
}

function App() {
  const [activeTab, setActiveTab] = useState('mapa')
  const { mapOnly, open: openPanel } = usePanels()
  const [headerSlot, setHeaderSlot] = useState(null)
  const [focusedTokenId, setFocusedTokenId] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [detailPanelOpen, setDetailPanelOpen] = useState(false)
  const [selectedEntity, setSelectedEntity] = useState(null)
  const [contextMenu, setContextMenu] = useState(null)
  const [isTvMode, setIsTvMode] = useState(false)
  const [generatorModalOpen, setGeneratorModalOpen] = useState(false)

  const [tableEntities, setTableEntities] = useLocalStorage('vtp_tableEntities', [])
  const combatStateRef = useRef({ order: null, round: 1, currentIndex: 0 })

  const [currentDialogue, setCurrentDialogue] = useState(null)

  useEffect(() => {
    const handleDialogue = (e) => {
      if (e.detail) setCurrentDialogue(e.detail)
    }
    window.addEventListener('vtt:npc_dialogue', handleDialogue)
    return () => window.removeEventListener('vtt:npc_dialogue', handleDialogue)
  }, [])

  // Server context (for broadcasting game state to connected players)
  const { status: serverStatus, broadcast, sessionCode } = useServer()
  const serverOnline = serverStatus === WS_STATUS.CONNECTED

  // ── Entity handlers ────────────────────────────────────────────────────────

  const handleSelectEntity = (entity) => {
    setSelectedEntity(entity)
    if (!entity) return
    if (activeTab === 'mapa') openPanel('ficha')
    else setDetailPanelOpen(true)
  }

  const handleAddToTable = async (entity) => {
    const prepared = toTableEntity(entity, await loadItemsById())
    setTableEntities(prev => [...prev, { ...prepared, tableId: Date.now() + Math.random() }])
  }

  useEffect(() => {
    const syncPoints = ({ detail: { id, stylePoint, creativityPoint } }) => {
      setTableEntities(prev => prev.map(entity => (
        entity.id === id ? { ...entity, stylePoint, creativityPoint } : entity
      )))
    }
    window.addEventListener('vtp:points_changed', syncPoints)
    return () => window.removeEventListener('vtp:points_changed', syncPoints)
  }, [setTableEntities])

  const handleUpdateTableEntity = useCallback((id, changes) => {
    const updates = clearNearDeathOnHeal(changes)
    let matchedCharId = null
    setTableEntities(prev => prev.map(e => {
      if (e.tableId === id || e.id === id) {
        if (e.id != null && getEntityKind(e) === 'hero') {
          matchedCharId = e.id
        }
        return { ...e, ...updates }
      }
      return e
    }))

    setSelectedEntity(prev =>
      prev && (prev.tableId === id || prev.id === id) ? { ...prev, ...updates } : prev
    )

    if (matchedCharId != null && db.characters) {
      db.characters.update(matchedCharId, updates).catch(() => {})
    }

    // Broadcast HP/effect/position changes to connected players
    if (serverOnline) {
      broadcast('entity_update', { id, changes: updates })
    }
  }, [serverOnline, broadcast, setTableEntities])

  const [editingCharacter, setEditingCharacter] = useState(null)
  const [editingEntity, setEditingEntity] = useState(null)

  const handleEditEntity = async (entity) => {
    if (!entity) return
    // If it's a character/hero, open CharacterForm in edit mode
    const kind = getEntityKind(entity)
    if (kind === 'hero') {
      setEditingCharacter(entity)
    } else if (kind === 'npc' || kind === 'creature') {
      const stored = entity.id != null ? await db[KIND_TABLES[kind]].get(entity.id) : null
      setEditingEntity({ kind, entity: stored || entity })
    } else {
      // For other entities, select and open DetailPanel
      handleSelectEntity(entity)
    }
  }

  const handleDeleteEntity = async (entity, kind) => {
    const tableName = KIND_TABLES[kind]
    if (!entity || !tableName || entity.id == null) return
    if (!window.confirm(`Deletar "${getI18nText(entity.name)}"? Essa ação não pode ser desfeita.`)) return
    try {
      await db[tableName].delete(entity.id)
      if (KIND_TABLES[getEntityKind(entity)] === tableName) {
        setTableEntities(prev => prev.filter(e => !isSameRecord(e, entity)))
      }
      setSelectedEntity(prev => (prev === entity || isSameRecord(prev, entity) ? null : prev))
      window.dispatchEvent(new CustomEvent('vtp:data_changed', { detail: { table: tableName } }))
      if (tableName === 'characters') window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
    } catch (err) {
      console.error('Erro ao deletar entidade:', err)
    }
  }

  const contextMenuFor = (kind) => (e, entity) => {
    e.preventDefault()
    const isCatalog = kind === 'ability' || kind === 'item'
    const typed = isCatalog ? entity : { ...entity, entityType: entity.entityType || kind }
    setContextMenu({
      position: { x: e.clientX, y: e.clientY },
      options: [
        { label: 'Ver Detalhes / Ficha', action: () => handleSelectEntity(typed) },
        ...(isCatalog ? [] : [
          { label: 'Adicionar à Mesa', action: () => handleAddToTable(typed) },
          { label: 'Editar',           action: () => handleEditEntity(typed) },
        ]),
        { label: 'Deletar', action: () => handleDeleteEntity(typed, kind), danger: true },
      ],
    })
  }

  const handleTableContextMenu = (e, entity) => {
    e.preventDefault()
    setContextMenu({
      position: { x: e.clientX, y: e.clientY },
      options: [
        { label: 'Ver Detalhes / Ficha', action: () => handleSelectEntity(entity) },
        { label: 'Editar',               action: () => handleEditEntity(entity) },
        {
          label: 'Remover da Mesa',
          action: () => setTableEntities(prev => prev.filter(item => item.tableId !== entity.tableId)),
          danger: true,
        },
      ],
    })
  }

  // ── Broadcast initiative/turn changes ─────────────────────────────────────
  // Exposed via window event so InitiativeTracker can trigger it without prop-drilling
  useEffect(() => {
    const handler = (evt) => {
      if (evt.detail) {
        combatStateRef.current = {
          order: evt.detail.order || combatStateRef.current.order,
          round: evt.detail.round ?? combatStateRef.current.round,
          currentIndex: evt.detail.currentIndex ?? combatStateRef.current.currentIndex,
        }
      }
      if (serverOnline) {
        broadcast('turn_change', evt.detail)
      }
    }
    window.addEventListener('vtp:turn_change', handler)
    return () => window.removeEventListener('vtp:turn_change', handler)
  }, [serverOnline, broadcast])

  // ── Apply player token moves from server ───────────────────────────────────
  useEffect(() => {
    const handler = (evt) => {
      const data = evt.detail?.data || {}
      const id = data.id ?? data.entityId
      const changes = data.changes ?? (data.x != null && data.y != null ? { mapX: data.x, mapY: data.y } : null)
      if (id != null && changes) handleUpdateTableEntity(id, changes)
    }
    window.addEventListener('vtp:token_move', handler)
    return () => window.removeEventListener('vtp:token_move', handler)
  }, [handleUpdateTableEntity])

  useEffect(() => {
    const onDice = (evt) => {
      const { data, from } = evt.detail || {}
      if (data) logDice(sessionCode, { ...data, author: from || data.author || data.playerName })
    }
    const onCombat = (evt) => {
      const { data } = evt.detail || {}
      if (!data?.attackType) return
      logCombat(sessionCode, {
        ...data,
        round: combatStateRef.current.round,
        target: data.defender,
        details: data.summary,
      })
    }
    window.addEventListener('vtp:dice_roll', onDice)
    window.addEventListener('vtp:combat_event', onCombat)
    return () => {
      window.removeEventListener('vtp:dice_roll', onDice)
      window.removeEventListener('vtp:combat_event', onCombat)
    }
  }, [sessionCode])

  // Broadcast full state whenever table changes or server comes online
  useEffect(() => {
    if (!serverOnline) return
    const entityMap = {}
    tableEntities.forEach(e => {
      entityMap[e.tableId || e.id] = e
    })
    const defaultOrder = [...tableEntities].sort((a, b) => (Number(b.initiative) || 0) - (Number(a.initiative) || 0))
    broadcast('game_state_update', {
      order: combatStateRef.current.order?.length ? combatStateRef.current.order : defaultOrder,
      round: combatStateRef.current.round || 1,
      currentIndex: combatStateRef.current.currentIndex || 0,
      entityMap
    })
  }, [tableEntities, serverOnline, broadcast])

  // ── Sync characters roster to server for player authentication & table sync ─
  const syncRoster = useCallback(async () => {
    try {
      const itemsById = await loadItemsById()
      const heroes = (await db.characters.toArray()).map(h => toTableEntity(h, itemsById))
      if (heroes.length > 0) {
        setTableEntities(prev => {
          let changed = false
          const next = prev.map(e => {
            if (typeof e.name !== 'string') changed = true
            const hero = getEntityKind(e) === 'hero' && heroes.find(h => h.id != null && e.id === h.id)
            if (hero) {
              changed = true
              return {
                ...e,
                ...hero,
                tableId: e.tableId,
                mapX: e.mapX ?? hero.mapX,
                mapY: e.mapY ?? hero.mapY,
                effects: e.effects ?? hero.effects,
              }
            }
            return typeof e.name === 'string' ? e : toTableEntity(e, itemsById)
          })
          return changed ? next : prev
        })
      }

      if (!serverOnline) return
      broadcast('roster_update', {
        characters: heroes.map(c => {
          const charName = typeof c.name === 'string' ? c.name : (c.name?.['pt-br'] || c.name?.['en-us'] || String(c.id))
          const surname = c.surname ? ` ${c.surname}` : ''
          return {
            id: c.id,
            name: charName + surname,
            classId: c.classId || '',
            level: c.level || 1,
            avatar: c.tokenImage || c.avatar || '',
            hasPassword: Boolean(c.password && c.password.trim().length > 0),
            password: c.password || '',
          }
        })
      })
    } catch (err) {
      console.error('[App] Failed to sync roster:', err)
    }
  }, [serverOnline, broadcast, setTableEntities])

  useEffect(() => {
    syncRoster()
    const handler = () => syncRoster()
    window.addEventListener('vtp:roster_changed', handler)
    return () => window.removeEventListener('vtp:roster_changed', handler)
  }, [syncRoster])

  // ── Page renderer ──────────────────────────────────────────────────────────

  const renderPage = () => {
    switch (activeTab) {
      case 'mapa':
        return <MapPage tableEntities={tableEntities} setTableEntities={setTableEntities} headerSlot={headerSlot} mapOnly={mapOnly} onOpenSheet={handleSelectEntity} onFocusToken={setFocusedTokenId} />
      case 'personagens':
        return <CharactersPage onSelectEntity={handleSelectEntity} onEntityContextMenu={contextMenuFor('hero')} />
      case 'npcs':
        return <NPCsPage onSelectEntity={handleSelectEntity} onEntityContextMenu={contextMenuFor('npc')} />
      case 'bestiario':
        return <BestiaryPage onSelectEntity={handleSelectEntity} onEntityContextMenu={contextMenuFor('creature')} />
      case 'habilidades':
        return <AbilitiesPage onSelectEntity={handleSelectEntity} onEntityContextMenu={contextMenuFor('ability')} />
      case 'itens':
        return <ItemsPage onSelectEntity={handleSelectEntity} onEntityContextMenu={contextMenuFor('item')} />
      case 'campanha':
        return <CampaignPage onSelectEntity={handleSelectEntity} onEntityContextMenu={handleTableContextMenu} />
      case 'dominios':
        return <DomainPage />
      case 'metricas':
        return <SessionAnalyticsPage />
      case 'servidor':
        return <ServerPage />
      default:
        return null
    }
  }

  const onMap = activeTab === 'mapa'

  if (isTvMode) {
    return <TvDisplayPage onExitTvMode={() => setIsTvMode(false)} />
  }

  return (
    <div className={`app-container ${onMap ? 'on-map' : ''}`}>
      {!(onMap && mapOnly) && <Header
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        serverOnline={serverOnline}
        onToggleTvMode={() => setIsTvMode(true)}
        onOpenGenerator={() => setGeneratorModalOpen(true)}
        onSlotReady={setHeaderSlot}
        tableEntities={tableEntities}
        onUpdateTableEntity={handleUpdateTableEntity}
      />}
      <div className="app-body">
        {['personagens', 'npcs', 'bestiario', 'habilidades', 'itens'].includes(activeTab) && (
          <Sidebar
            isOpen={sidebarOpen}
            onToggle={() => setSidebarOpen(!sidebarOpen)}
            activeTab={activeTab}
            onSelectEntity={handleSelectEntity}
          />
        )}
        <MainContent>
          <ErrorBoundary key={activeTab}>{renderPage()}</ErrorBoundary>
        </MainContent>
        {(onMap || detailPanelOpen) && <DetailPanel
          floating={onMap}
          onClose={() => setDetailPanelOpen(false)}
          entity={selectedEntity}
          onAddToTable={handleAddToTable}
          onLog={message => window.dispatchEvent(new CustomEvent('vtp:log', { detail: message }))}
          tableEntities={tableEntities}
          onUpdateTableEntity={handleUpdateTableEntity}
        />}
      </div>
      <ErrorBoundary>
        <MesaDock
          onMap={onMap}
          tableEntities={tableEntities}
          onUpdateTableEntity={handleUpdateTableEntity}
          focusedTokenId={focusedTokenId}
          onFocusToken={setFocusedTokenId}
        />
      </ErrorBoundary>

      {generatorModalOpen && (
        <NpcGenerator
          onClose={() => setGeneratorModalOpen(false)}
          onAddEntity={handleAddToTable}
        />
      )}

      {editingCharacter && (
        <Modal
          isOpen={!!editingCharacter}
          onClose={() => setEditingCharacter(null)}
          title={`Editar Personagem — ${getI18nText(editingCharacter.name) || 'Herói'}`}
        >
          <CharacterForm
            campaignId={editingCharacter.campaignId || 'coalizao'}
            editCharacter={editingCharacter}
            onSave={() => {
              setEditingCharacter(null)
              window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
            }}
            onCancel={() => setEditingCharacter(null)}
          />
        </Modal>
      )}

      {editingEntity && (
        <Modal
          isOpen
          onClose={() => setEditingEntity(null)}
          title={`Editar: ${getI18nText(editingEntity.entity.name)}`}
        >
          <EntityForm
            entityType={editingEntity.kind}
            entity={editingEntity.entity}
            onSave={() => {
              setEditingEntity(null)
              window.dispatchEvent(new CustomEvent('vtp:data_changed', { detail: { table: KIND_TABLES[editingEntity.kind] } }))
            }}
            onCancel={() => setEditingEntity(null)}
          />
        </Modal>
      )}

      {contextMenu && (
        <ContextMenu
          position={contextMenu.position}
          options={contextMenu.options}
          onClose={() => setContextMenu(null)}
        />
      )}

      {currentDialogue && (
        <NpcSpotlightOverlay
          dialogue={currentDialogue}
          onDismiss={() => setCurrentDialogue(null)}
        />
      )}
    </div>
  )
}

export default App
