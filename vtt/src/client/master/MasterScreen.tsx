import { useEffect, useRef, useState, type MouseEvent } from 'react'
import ErrorBoundary from '../ui/ErrorBoundary.tsx'
import Modal from '../ui/Modal.tsx'
import { usePanels } from '../ui/usePanels.ts'
import { getI18nText } from '../../rules/text.ts'
import { getEntityKind, isSameRecord, KIND_TABLES, type Entity, type EntityKind } from '../../rules/entity.ts'
import type { Dialogue } from '../dialogue.ts'
import SpokenLine from '../SpokenLine.tsx'
import BeingForm from './beings/BeingForm.tsx'
import type { StoredBeing } from './beings/draft.ts'
import HeroForm from './beings/HeroForm.tsx'
import CampaignPage from './campaign/CampaignPage.tsx'
import { getCampaignId } from './campaignId.ts'
import { BestiaryPage, HeroesPage, NpcsPage } from './catalog/BeingPages.tsx'
import { getTable, type CatalogRecord } from './catalog/records.ts'
import { AbilitiesPage, ItemsPage, PlacesPage } from './catalog/ReferencePages.tsx'
import { useDiscordBattle } from './combat/useDiscordBattle.ts'
import { useBattle } from './combat/useBattle.ts'
import ServerPage from './connection/ServerPage.tsx'
import { useServer } from './connection/useServer.ts'
import ContextMenu, { type MenuOption } from './ContextMenu.tsx'
import Header from './Header.tsx'
import type { MapEntity } from '../player/map/scene.ts'
import MapPage from './map/MapPage.tsx'
import TellyScreen from './map/TellyScreen.tsx'
import type { MapBeing } from './map/useMapTools.ts'
import MetricsPage from './metrics/MetricsPage.tsx'
import { useTableLog } from './metrics/useTableLog.ts'
import { useSheetSync } from './sheets/useSheetSync.ts'
import Dock from './table/Dock.tsx'
import SheetPanel, { type Shown } from './table/SheetPanel.tsx'
import { diffBeings, keyOf } from './table/diffBeings.ts'
import { useBeings } from './table/useBeings.ts'
import type { TabId } from './tabs.ts'

interface Editing {
  kind: EntityKind
  being: StoredBeing
}

const writeLog = (message: string) => window.dispatchEvent(new CustomEvent('vtp:log', { detail: message }))
const announceChange = (table: string) => window.dispatchEvent(new CustomEvent('vtp:data_changed', { detail: { table } }))

export default function MasterScreen() {
  const { sessionCode, isOnline, broadcast } = useServer()
  const { mapOnly, open: openPanel } = usePanels()
  const { beings, setBeings, update, add, remove } = useBeings()
  const [tab, setTab] = useState<TabId>('mapa')
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)
  const [focusedId, setFocusedId] = useState<number | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [menu, setMenu] = useState<{ position: { x: number, y: number }, options: MenuOption[] } | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [dialogue, setDialogue] = useState<Dialogue | null>(null)
  const [isTelly, setIsTelly] = useState(false)
  const controls = useBattle(beings, update, writeLog, setFocusedId)
  const { battle } = controls
  const onMap = tab === 'mapa'
  const latestBattle = useRef(battle)
  const sentBeings = useRef<MapBeing[] | null>(null)

  useTableLog(sessionCode, battle.round)
  useSheetSync()
  useDiscordBattle({ controls, beings, onUpdate: update, onLog: writeLog })

  useEffect(() => {
    if (latestBattle.current === battle) return
    latestBattle.current = battle
    if (isOnline) broadcast('turn_change', { ...battle, isFighting: battle.order.length > 0, currentEntityName: battle.order[battle.currentIndex]?.name ?? '' })
  }, [battle, isOnline, broadcast])

  useEffect(() => {
    if (!isOnline) {
      sentBeings.current = null
      return
    }
    const updates = sentBeings.current && diffBeings(sentBeings.current, beings)
    const isSent = updates
      ? updates.every(update => broadcast('entity_update', update))
      : broadcast('game_state_update', {
        ...latestBattle.current,
        isFighting: latestBattle.current.order.length > 0,
        entityMap: Object.fromEntries(beings.map(being => [keyOf(being), being])),
      })
    sentBeings.current = isSent ? beings : null
  }, [beings, isOnline, broadcast])

  const openSheet = (being: object) => {
    setShown(being as Shown)
    openPanel('ficha')
  }

  const addToTable = async (record: object) => {
    const seated = await add(record as Entity)
    if (!seated) return
    setFocusedId(seated.tableId)
    setTab('mapa')
  }

  const edit = async (record: CatalogRecord) => {
    const kind = getEntityKind(record as Entity)
    if (!kind) return
    const stored = record.id == null ? undefined : await getTable(KIND_TABLES[kind]).get(record.id)
    setEditing({ kind, being: (stored ?? record) as StoredBeing })
  }

  const finishEditing = () => {
    if (editing && editing.kind !== 'hero') announceChange(KIND_TABLES[editing.kind])
    setEditing(null)
  }

  const erase = async (record: CatalogRecord, kind: keyof typeof KIND_TABLES) => {
    if (record.id == null || !window.confirm(`Excluir "${getI18nText(record.name)}"? Essa ação não pode ser desfeita.`)) return
    const table = KIND_TABLES[kind]
    try {
      await getTable(table).delete(record.id)
    } catch (error) {
      console.error('Não consegui excluir:', error)
      window.alert('Não consegui excluir. Tente de novo.')
      return
    }
    if (kind !== 'ability' && kind !== 'item') remove(record as Entity)
    if (isSameRecord(shown as Entity | null, record as Entity)) setShown(null)
    announceChange(table)
    if (kind === 'hero') window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
  }

  const handlersOf = (kind: keyof typeof KIND_TABLES) => {
    const typed = (record: CatalogRecord) => (kind === 'ability' || kind === 'item' ? record : { ...record, entityType: record.entityType || kind })
    const onDelete = (record: CatalogRecord) => { void erase(typed(record), kind) }
    const onAddToTable = (record: CatalogRecord) => { void addToTable(typed(record)) }
    const onEdit = (record: CatalogRecord) => { void edit(typed(record)) }
    const onContextMenu = (event: MouseEvent, record: CatalogRecord) => {
      event.preventDefault()
      setMenu({
        position: { x: event.clientX, y: event.clientY },
        options: [
          ...(kind === 'ability' || kind === 'item' ? [] : [
            { label: 'Adicionar à Mesa', action: () => onAddToTable(record) },
            { label: 'Editar', action: () => onEdit(record) },
          ]),
          { label: 'Excluir', action: () => onDelete(record), isDanger: true },
        ],
      })
    }
    return { onContextMenu, onAddToTable, onEdit, onDelete }
  }

  const renderPage = () => {
    switch (tab) {
      case 'mapa': return <MapPage beings={beings} onChangeBeings={setBeings} onUpdate={update} headerSlot={headerSlot} isBare={mapOnly} onOpenSheet={openSheet} onFocus={setFocusedId} />
      case 'personagens': return <HeroesPage {...handlersOf('hero')} />
      case 'npcs': return <NpcsPage {...handlersOf('npc')} />
      case 'bestiario': return <BestiaryPage {...handlersOf('creature')} />
      case 'habilidades': return <AbilitiesPage {...handlersOf('ability')} />
      case 'itens': return <ItemsPage {...handlersOf('item')} />
      case 'campanha': return <CampaignPage />
      case 'dominios': return <PlacesPage />
      case 'metricas': return <MetricsPage />
      case 'servidor': return <ServerPage />
    }
  }

  if (isTelly) return <TellyScreen beings={beings as MapEntity[]} onLeave={() => setIsTelly(false)} />

  return (
    <div className={`app-container ${onMap ? 'on-map' : ''}`}>
      {!(onMap && mapOnly) && (
        <Header
          tab={tab}
          beings={beings}
          onTab={setTab}
          onTelly={() => setIsTelly(true)}
          onSlotReady={setHeaderSlot}
          onUpdate={update}
          onAdd={record => { void addToTable(record) }}
          onSpeak={setDialogue}
        />
      )}
      <div className="app-body">
        <main className="main-content"><ErrorBoundary key={tab}>{renderPage()}</ErrorBoundary></main>
        {onMap && <SheetPanel entity={shown} beings={beings} onAddToTable={record => { void addToTable(record) }} onUpdate={update} onLog={writeLog} />}
      </div>
      <ErrorBoundary><Dock onMap={onMap} beings={beings} controls={controls} focusedId={focusedId} onUpdate={update} /></ErrorBoundary>
      {editing && (
        <Modal isOpen onClose={() => setEditing(null)} title={`Editar ${getI18nText(editing.being.name)}`}>
          {editing.kind === 'hero'
            ? <HeroForm campaignId={getCampaignId()} hero={editing.being} onSave={finishEditing} onCancel={() => setEditing(null)} />
            : <BeingForm kind={editing.kind} being={editing.being} onSave={finishEditing} onCancel={() => setEditing(null)} />}
        </Modal>
      )}
      {menu && <ContextMenu position={menu.position} options={menu.options} onClose={() => setMenu(null)} />}
      {dialogue && <SpokenLine dialogue={dialogue} onClose={() => setDialogue(null)} />}
    </div>
  )
}
