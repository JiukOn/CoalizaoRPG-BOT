import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { compressToWebP } from '@shared/utils/imageCompressor.js'

const WALL_TOOLS = [
  { id: 'wall', label: 'Parede', hint: 'Bloqueia visão e passagem', icon: 'parede' },
  { id: 'door', label: 'Porta', hint: 'Abre, fecha e tranca', icon: 'porta' },
  { id: 'window', label: 'Janela', hint: 'Deixa ver, não deixa passar', icon: 'janela' },
  { id: 'cliff', label: 'Penhasco', hint: 'Visão de um lado só', icon: 'camadas' },
]

const EXTRA_TOOLS = [
  { id: 'pan', label: 'Arrastar o mapa', icon: 'mover' },
  { id: 'draw', label: 'Desenhar', icon: 'lapis' },
  { id: 'text', label: 'Escrever no mapa', icon: 'texto' },
  { id: 'erase', label: 'Apagar', icon: 'borracha' },
]

const FOG_TOOLS = ['fog_reveal', 'fog_hide']
const AOE_RADII = [3, 4.5, 6, 9, 12, 15]

export function MapImageInput({ onUploadMap }) {
  return (
    <input
      type="file"
      accept="image/png,image/jpeg,image/webp"
      style={{ display: 'none' }}
      onChange={(e) => {
        const file = e.target.files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = async (event) => {
          const compressed = await compressToWebP(event.target.result, { maxWidth: 3000, maxHeight: 3000, quality: 0.8 })
          onUploadMap(compressed)
        }
        reader.readAsDataURL(file)
      }}
    />
  )
}

function RailButton({ icon, label, active, onClick }) {
  return (
    <button
      className={`rail-button ${active ? 'is-on' : ''}`}
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
    >
      <Glyph name={icon} size={24} />
    </button>
  )
}

function Choice({ icon, label, hint, active, onClick }) {
  return (
    <button className={`rail-choice ${active ? 'is-on' : ''}`} aria-pressed={active} onClick={onClick}>
      <Glyph name={icon} size={20} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </button>
  )
}

export default function MapToolbar({
  activeTool,
  onToolChange,
  onUploadMap,
  gridConfig,
  onGridConfigChange,
  snapToGrid,
  onSnapChange,
  fogEnabled,
  onFogToggle,
  onRevealAll,
  onHideAll,
  onClearDrawing,
  drawColor,
  drawSize,
  onDrawColorChange,
  onDrawSizeChange,
  scale,
  onZoomIn,
  onZoomOut,
  onResetView,
  aoeConfig = { shape: 'circle', radiusMeters: 6, color: '#e4573d' },
  onAoeConfigChange,
  onClearAoe,
  currentWeather = 'none',
  onOpenWeatherModal,
  onOpenDungeonModal,
  fogBrushSize = 1,
  onFogBrushSizeChange,
  onOpenTVModal,
}) {
  const [flyout, setFlyout] = useState(null)

  const isWall = WALL_TOOLS.some(w => w.id === activeTool)
  const isFog = FOG_TOOLS.includes(activeTool)
  const wall = WALL_TOOLS.find(w => w.id === activeTool)

  const pick = (tool, panel = null) => {
    onToolChange(tool)
    setFlyout(panel)
  }
  const toggleFlyout = (panel) => setFlyout(prev => (prev === panel ? null : panel))

  const titles = { wall: 'Paredes', fog: 'Névoa', aoe: 'Área de efeito', draw: 'Desenho', more: 'Mais' }

  return (
    <>
      <div className="plate rail" role="toolbar" aria-orientation="vertical" aria-label="Ferramentas do mapa">
        <RailButton icon="selecionar" label="Selecionar e mover" active={activeTool === 'select'} onClick={() => pick('select')} />
        <RailButton icon="medir" label="Medir distância" active={activeTool === 'measure'} onClick={() => pick('measure')} />
        <RailButton icon="nevoa" label="Névoa" active={isFog} onClick={() => toggleFlyout('fog')} />
        <RailButton
          icon="area"
          label="Área de efeito"
          active={activeTool === 'aoe'}
          onClick={() => (activeTool === 'aoe' ? toggleFlyout('aoe') : pick('aoe', 'aoe'))}
        />
        <RailButton
          icon={wall?.icon || 'parede'}
          label="Paredes e portas"
          active={isWall}
          onClick={() => (isWall ? toggleFlyout('wall') : pick('wall', 'wall'))}
        />
        <RailButton icon="marcador" label="Marcador secreto" active={activeTool === 'marker'} onClick={() => pick('marker')} />
        <RailButton
          icon="mais"
          label="Mais ferramentas"
          active={EXTRA_TOOLS.some(t => t.id === activeTool)}
          onClick={() => toggleFlyout('more')}
        />
      </div>

      {flyout && (
        <div className="plate rail-flyout">
          <h2>
            {titles[flyout]}
            <button className="btn btn-ghost btn-icon" onClick={() => setFlyout(null)} aria-label={`Fechar ${titles[flyout]}`}>
              <Glyph name="fechar" size={16} />
            </button>
          </h2>

          {flyout === 'wall' && WALL_TOOLS.map(w => (
            <Choice key={w.id} {...w} active={activeTool === w.id} onClick={() => onToolChange(w.id)} />
          ))}

          {flyout === 'fog' && (
            <>
              <Choice
                icon={fogEnabled ? 'ligado' : 'desligado'}
                label={fogEnabled ? 'Névoa ligada' : 'Névoa desligada'}
                active={fogEnabled}
                onClick={() => {
                  onFogToggle(!fogEnabled)
                  if (fogEnabled && isFog) onToolChange('select')
                }}
              />
              {fogEnabled && (
                <>
                  <Choice icon="olho" label="Pincel de revelar" active={activeTool === 'fog_reveal'} onClick={() => onToolChange(activeTool === 'fog_reveal' ? 'select' : 'fog_reveal')} />
                  <Choice icon="oculto" label="Pincel de esconder" active={activeTool === 'fog_hide'} onClick={() => onToolChange(activeTool === 'fog_hide' ? 'select' : 'fog_hide')} />
                  <label className="rail-row">
                    Pincel
                    <select className="input select" style={{ width: 150 }} value={fogBrushSize} onChange={e => onFogBrushSizeChange?.(parseInt(e.target.value, 10))}>
                      <option value="1">1 quadrado</option>
                      <option value="3">3 quadrados</option>
                      <option value="5">5 quadrados</option>
                    </select>
                  </label>
                  <div className="rail-row">
                    <button className="btn btn-secondary btn-sm" onClick={onRevealAll}>Revelar tudo</button>
                    <button className="btn btn-secondary btn-sm" onClick={onHideAll}>Cobrir tudo</button>
                  </div>
                </>
              )}
            </>
          )}

          {flyout === 'aoe' && (
            <>
              <div className="segmented">
                {[['circle', 'Círculo'], ['cone', 'Cone'], ['line', 'Linha']].map(([id, label]) => (
                  <button
                    key={id}
                    className={(aoeConfig.shape || 'circle') === id ? 'is-on' : ''}
                    onClick={() => onAoeConfigChange?.({ ...aoeConfig, shape: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="rail-row">
                Alcance
                <select className="input select" style={{ width: 130 }} value={aoeConfig.radiusMeters || 6} onChange={e => onAoeConfigChange?.({ ...aoeConfig, radiusMeters: parseFloat(e.target.value) })}>
                  {AOE_RADII.map(m => <option key={m} value={m}>{String(m).replace('.', ',')} m</option>)}
                </select>
              </label>
              <label className="rail-row">
                Cor
                <input className="swatch" type="color" value={aoeConfig.color || '#e4573d'} onChange={e => onAoeConfigChange?.({ ...aoeConfig, color: e.target.value })} />
              </label>
              {onClearAoe && <button className="btn btn-secondary btn-sm" onClick={onClearAoe}>Limpar área</button>}
            </>
          )}

          {flyout === 'draw' && (
            <>
              <label className="rail-row">
                Cor
                <input className="swatch" type="color" value={drawColor} onChange={e => onDrawColorChange(e.target.value)} />
              </label>
              <label className="rail-row">
                Traço
                <input type="range" min={2} max={24} value={drawSize} onChange={e => onDrawSizeChange(parseInt(e.target.value, 10))} style={{ width: 130 }} />
              </label>
              <button className="btn btn-secondary btn-sm" onClick={onClearDrawing}>Limpar desenhos, paredes e textos</button>
            </>
          )}

          {flyout === 'more' && (
            <>
              {EXTRA_TOOLS.map(tool => (
                <Choice key={tool.id} {...tool} active={activeTool === tool.id} onClick={() => pick(tool.id, tool.id === 'draw' ? 'draw' : null)} />
              ))}
              <div className="divider" style={{ margin: '4px 0' }} />
              <label className="rail-choice">
                <MapImageInput onUploadMap={onUploadMap} />
                <Glyph name="imagem" size={20} /> Trocar imagem do mapa
              </label>
              {onOpenDungeonModal && <Choice icon="castelo" label="Gerar masmorra" onClick={onOpenDungeonModal} />}
              {onOpenWeatherModal && <Choice icon="chuva" label="Clima" active={currentWeather !== 'none'} onClick={onOpenWeatherModal} />}
              {onOpenTVModal && <Choice icon="telao" label="TV e miniaturas" onClick={onOpenTVModal} />}
              <div className="divider" style={{ margin: '4px 0' }} />
              <Choice icon="grade" label="Mostrar grade" active={gridConfig.show} onClick={() => onGridConfigChange({ ...gridConfig, show: !gridConfig.show })} />
              <Choice icon="alvo" label="Encaixar na grade" active={snapToGrid} onClick={() => onSnapChange(!snapToGrid)} />
              <label className="rail-row">
                Quadrado (px)
                <input
                  className="input"
                  type="number"
                  min={16}
                  max={150}
                  value={gridConfig.size}
                  onChange={e => onGridConfigChange({ ...gridConfig, size: Math.max(16, parseInt(e.target.value, 10) || 50) })}
                  style={{ width: 80 }}
                />
              </label>
              <label className="rail-row">
                Cor da grade
                <input className="swatch" type="color" value={gridConfig.color} onChange={e => onGridConfigChange({ ...gridConfig, color: e.target.value })} />
              </label>
              <label className="rail-row">
                Força da grade
                <input type="range" min={0.05} max={1} step={0.05} value={gridConfig.opacity} onChange={e => onGridConfigChange({ ...gridConfig, opacity: parseFloat(e.target.value) })} style={{ width: 110 }} />
              </label>
            </>
          )}
        </div>
      )}

      <div className="plate zoom-plate">
        <button className="btn btn-ghost btn-icon" onClick={onZoomOut} aria-label="Afastar" title="Afastar"><Glyph name="min" size={16} /></button>
        <span>{Math.round(scale * 100)}%</span>
        <button className="btn btn-ghost btn-icon" onClick={onZoomIn} aria-label="Aproximar" title="Aproximar"><Glyph name="mais" size={16} /></button>
        <button className="btn btn-ghost btn-icon" onClick={onResetView} aria-label="Voltar ao início do mapa" title="Voltar ao início do mapa"><Glyph name="renovar" size={16} /></button>
      </div>
    </>
  )
}
