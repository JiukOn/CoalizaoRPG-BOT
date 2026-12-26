import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import PictureInput from './PictureInput.tsx'
import { everyCell, type TableMap } from './tableMap.ts'
import { isFogTool, isWallTool, type ChangeSettings, type Tool, type ToolSettings } from './tools.ts'
import type { ChangeMap } from './useMaps.ts'

interface Props {
  map: TableMap
  settings: ToolSettings
  onChange: ChangeMap
  onSettings: ChangeSettings
  onClearArea: () => void
  onDungeon: () => void
  onWeather: () => void
  onTelly: () => void
}

type Flyout = 'wall' | 'fog' | 'aoe' | 'draw' | 'more'

interface ToolOption {
  id: Tool
  label: string
  icon: string
  hint?: string
}

const TITLES: Record<Flyout, string> = { wall: 'Paredes', fog: 'Névoa', aoe: 'Área de efeito', draw: 'Desenho', more: 'Mais' }
const WALLS: ToolOption[] = [
  { id: 'wall', label: 'Parede', hint: 'Bloqueia visão e passagem', icon: 'parede' },
  { id: 'door', label: 'Porta', hint: 'Abre, fecha e tranca com um clique', icon: 'porta' },
  { id: 'window', label: 'Janela', hint: 'Deixa ver, não deixa passar', icon: 'janela' },
  { id: 'cliff', label: 'Penhasco', hint: 'Visão de um lado só', icon: 'camadas' },
]
const EXTRAS: ToolOption[] = [
  { id: 'pan', label: 'Arrastar o mapa', icon: 'mover' },
  { id: 'ping', label: 'Chamar atenção', icon: 'sinal' },
  { id: 'draw', label: 'Desenhar', icon: 'lapis' },
  { id: 'text', label: 'Escrever no mapa', icon: 'texto' },
  { id: 'erase', label: 'Apagar', icon: 'borracha' },
]
const SHAPES = [['circle', 'Círculo'], ['cone', 'Cone'], ['line', 'Linha']] as const
const RADII = [3, 4.5, 6, 9, 12, 15]
const BRUSHES = [1, 3, 5]
const GRID_LIMITS = { min: 16, max: 150 }

function RailButton({ icon, label, active, onClick }: { icon: string, label: string, active: boolean, onClick: () => void }) {
  return (
    <button type="button" className={`rail-button ${active ? 'is-on' : ''}`} onClick={onClick} aria-label={label} aria-pressed={active} title={label}>
      <Glyph name={icon} size={24} />
    </button>
  )
}

function Choice({ icon, label, hint, active = false, onClick }: { icon: string, label: string, hint?: string, active?: boolean, onClick: () => void }) {
  return (
    <button type="button" className={`rail-choice ${active ? 'is-on' : ''}`} aria-pressed={active} onClick={onClick}>
      <Glyph name={icon} size={20} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </button>
  )
}

export default function Toolbar({ map, settings, onChange, onSettings, onClearArea, onDungeon, onWeather, onTelly }: Props) {
  const [flyout, setFlyout] = useState<Flyout | null>(null)
  const { tool, area } = settings
  const { gridConfig: grid, fogEnabled } = map

  const pick = (next: Tool, panel: Flyout | null = null) => {
    onSettings({ tool: next })
    setFlyout(panel)
  }
  const toggle = (panel: Flyout) => setFlyout(current => (current === panel ? null : panel))
  const switchTool = (next: Tool) => onSettings({ tool: tool === next ? 'select' : next })
  const changeGrid = (changes: Partial<TableMap['gridConfig']>) => onChange({ gridConfig: { ...grid, ...changes } })
  const changeArea = (changes: Partial<ToolSettings['area']>) => onSettings({ area: { ...area, ...changes } })

  const toggleFog = () => {
    onChange({ fogEnabled: !fogEnabled })
    if (fogEnabled && isFogTool(tool)) onSettings({ tool: 'select' })
  }

  const clearDrawings = () => {
    if (window.confirm('Apagar todos os desenhos, paredes e textos deste mapa?')) onChange({ drawPaths: [], wallSegments: [], textLabels: [] })
  }

  return (
    <>
      <div className="plate rail" role="toolbar" aria-orientation="vertical" aria-label="Ferramentas do mapa">
        <RailButton icon="selecionar" label="Selecionar e mover" active={tool === 'select'} onClick={() => pick('select')} />
        <RailButton icon="medir" label="Medir distância" active={tool === 'measure'} onClick={() => pick('measure')} />
        <RailButton icon="nevoa" label="Névoa" active={isFogTool(tool)} onClick={() => toggle('fog')} />
        <RailButton icon="area" label="Área de efeito" active={tool === 'aoe'} onClick={() => (tool === 'aoe' ? toggle('aoe') : pick('aoe', 'aoe'))} />
        <RailButton icon={WALLS.find(({ id }) => id === tool)?.icon ?? 'parede'} label="Paredes e portas" active={isWallTool(tool)} onClick={() => (isWallTool(tool) ? toggle('wall') : pick('wall', 'wall'))} />
        <RailButton icon="marcador" label="Marcador secreto" active={tool === 'marker'} onClick={() => pick('marker')} />
        <RailButton icon="mais" label="Mais ferramentas" active={EXTRAS.some(({ id }) => id === tool)} onClick={() => toggle('more')} />
      </div>

      {flyout && (
        <div className="plate rail-flyout" role="group" aria-label={TITLES[flyout]}>
          <h2>
            {TITLES[flyout]}
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => setFlyout(null)} aria-label={`Fechar ${TITLES[flyout]}`}><Glyph name="fechar" size={16} /></button>
          </h2>

          {flyout === 'wall' && WALLS.map(({ id, ...option }) => <Choice key={id} {...option} active={tool === id} onClick={() => onSettings({ tool: id })} />)}

          {flyout === 'fog' && (
            <>
              <Choice icon={fogEnabled ? 'ligado' : 'desligado'} label={fogEnabled ? 'Névoa ligada' : 'Névoa desligada'} active={fogEnabled} onClick={toggleFog} />
              {fogEnabled && (
                <>
                  <Choice icon="olho" label="Pincel de revelar" active={tool === 'fog_reveal'} onClick={() => switchTool('fog_reveal')} />
                  <Choice icon="oculto" label="Pincel de esconder" active={tool === 'fog_hide'} onClick={() => switchTool('fog_hide')} />
                  <label className="rail-row">
                    Pincel
                    <select className="input select" style={{ width: 150 }} value={settings.brush} onChange={event => onSettings({ brush: Number(event.target.value) })}>
                      {BRUSHES.map(brush => <option key={brush} value={brush}>{brush === 1 ? '1 quadrado' : `${brush} quadrados`}</option>)}
                    </select>
                  </label>
                  <div className="rail-row">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ revealedCells: everyCell(grid) })}>Revelar tudo</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ revealedCells: new Set() })}>Cobrir tudo</button>
                  </div>
                </>
              )}
            </>
          )}

          {flyout === 'aoe' && (
            <>
              <div className="segmented" role="group" aria-label="Forma da área">
                {SHAPES.map(([id, label]) => <button key={id} type="button" className={area.shape === id ? 'is-on' : ''} aria-pressed={area.shape === id} onClick={() => changeArea({ shape: id })}>{label}</button>)}
              </div>
              <label className="rail-row">
                Alcance
                <select className="input select" style={{ width: 130 }} value={area.radiusMeters} onChange={event => changeArea({ radiusMeters: Number(event.target.value) })}>
                  {RADII.map(meters => <option key={meters} value={meters}>{String(meters).replace('.', ',')} m</option>)}
                </select>
              </label>
              <label className="rail-row">Cor<input className="swatch" type="color" value={area.color} onChange={event => changeArea({ color: event.target.value })} /></label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClearArea}>Limpar área</button>
            </>
          )}

          {flyout === 'draw' && (
            <>
              <label className="rail-row">Cor<input className="swatch" type="color" value={settings.drawColor} onChange={event => onSettings({ drawColor: event.target.value })} /></label>
              <label className="rail-row">Traço<input type="range" min={2} max={24} value={settings.drawSize} onChange={event => onSettings({ drawSize: Number(event.target.value) })} style={{ width: 130 }} /></label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearDrawings}>Limpar desenhos, paredes e textos</button>
            </>
          )}

          {flyout === 'more' && (
            <>
              {EXTRAS.map(({ id, ...option }) => <Choice key={id} {...option} active={tool === id} onClick={() => pick(id, id === 'draw' ? 'draw' : null)} />)}
              <div className="divider" style={{ margin: '4px 0' }} />
              <PictureInput className="rail-choice" onPick={imageData => onChange({ imageData })}><Glyph name="imagem" size={20} /> Trocar imagem do mapa</PictureInput>
              <Choice icon="castelo" label="Gerar masmorra" onClick={onDungeon} />
              <Choice icon="chuva" label="Clima e biomas" active={map.weather !== 'none'} onClick={onWeather} />
              <Choice icon="telao" label="TV e miniaturas" onClick={onTelly} />
              <div className="divider" style={{ margin: '4px 0' }} />
              <Choice icon="grade" label="Mostrar grade" active={grid.show} onClick={() => changeGrid({ show: !grid.show })} />
              <Choice icon="alvo" label="Encaixar na grade" active={settings.snaps} onClick={() => onSettings({ snaps: !settings.snaps })} />
              <label className="rail-row">
                Quadrado (px)
                <input
                  key={grid.size}
                  className="input"
                  type="number"
                  {...GRID_LIMITS}
                  defaultValue={grid.size}
                  onBlur={event => changeGrid({ size: Math.min(GRID_LIMITS.max, Math.max(GRID_LIMITS.min, Math.round(Number(event.target.value)) || grid.size)) })}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  style={{ width: 80 }}
                />
              </label>
              <label className="rail-row">Cor da grade<input className="swatch" type="color" value={grid.color} onChange={event => changeGrid({ color: event.target.value })} /></label>
              <label className="rail-row">Força da grade<input type="range" min={0.05} max={1} step={0.05} value={grid.opacity} onChange={event => changeGrid({ opacity: Number(event.target.value) })} style={{ width: 110 }} /></label>
            </>
          )}
        </div>
      )}
    </>
  )
}
