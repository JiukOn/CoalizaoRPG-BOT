import { useEffect, useMemo, useRef, useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityKind } from '../../../rules/entity.ts'
import PlayerMap from '../../player/map/PlayerMap.tsx'
import type { MapEntity } from '../../player/map/scene.ts'
import { openMap, storeMap, type StoredMap } from './tableMap.ts'
import { listMaps, pickActive } from './useMaps.ts'
import styles from './Map.module.css'

interface Props {
  beings: MapEntity[]
  onLeave: () => void
}

const IDLE_MS = 3000

export default function TellyScreen({ beings, onLeave }: Props) {
  const [maps, setMaps] = useState<StoredMap[]>([])
  const [mapId, setMapId] = useState<number | null>(null)
  const [isIdle, setIsIdle] = useState(false)
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const wake = () => {
    setIsIdle(false)
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setIsIdle(true), IDLE_MS)
  }

  useEffect(() => {
    void listMaps().then(records => {
      setMaps(records)
      setMapId(pickActive(records)?.id ?? null)
    })
    idleTimer.current = setTimeout(() => setIsIdle(true), IDLE_MS)
    return () => clearTimeout(idleTimer.current)
  }, [])

  const shown = useMemo(() => {
    const record = maps.find(({ id }) => id === mapId)
    return record ? { ...storeMap(openMap(record)), markers: (record.markers ?? []).filter(({ revealed }) => revealed) } : null
  }, [maps, mapId])
  const entityMap = useMemo(() => Object.fromEntries(beings.map(being => [being.tableId, being])), [beings])
  const party = useMemo(() => beings.filter(being => getEntityKind(being) === 'hero'), [beings])

  const toggleFullscreen = () => {
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    change.catch(() => {})
  }

  return (
    <div className={styles.screen} data-idle={isIdle} onPointerMove={wake} onPointerDown={wake}>
      <PlayerMap mapData={shown} imageAddress={shown?.imageData ?? null} party={party} entityMap={entityMap} />
      <div className={`plate ${styles.controls}`}>
        <button type="button" className="btn btn-ghost icon-text" onClick={onLeave}><Glyph name="voltar" size={18} /> Sair do telão</button>
        {maps.length > 1 && (
          <select className="input select" aria-label="Mapa no telão" value={mapId ?? ''} onChange={event => setMapId(Number(event.target.value))}>
            {maps.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        <button type="button" className="btn btn-ghost btn-icon" onClick={toggleFullscreen} aria-label="Ligar ou desligar tela cheia" title="Tela cheia"><Glyph name="ampliar" size={18} /></button>
      </div>
    </div>
  )
}
