/* ActionBar.jsx — Floating quick-action bar for player screen */
import { getNearDeath } from '@rules/nearDeath.ts'
import { getFinalAttributes } from '@rules/attributes.ts'
import { useState } from 'react'
import { Zap, Heart, FlaskConical, Shield, Sparkles, Glyph } from '@shared/icons/index.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { ATTRIBUTES, getBonus } from '@rules/attributes.ts'
import { canAct as canEntityAct, getBlock } from '@rules/effects.ts'
import { STEALTH_MODES, VISIBLE } from '@rules/stealth.ts'
import { findLauncher, getLoaded, listProjectiles } from '@rules/projectiles.ts'
import { getTendencyName, toTendencyList } from '@shared/utils/tendencies.js'
import InvestigationTray from '@client/player/InvestigationTray.tsx'
import { findCatalogItem, getConsumables } from '@shared/utils/consumables.js'
import { BASE_ITEMS } from '@data/items/index.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

export default function ActionBar({
  entity,
  playerName,
  wsSend,
  addLog,
  onAction,
  targetId = null,
  targetName = null,
  targetDistance = null,
  targetCover = null,
  canAct = true,
  onOpenSkills,
  onOpenCombat,
  onOpenHotbar,
}) {
  const [shown, setShown] = useState(null)
  const [activeSubmenu, setActiveSubmenu] = useState(null) // 'attributes' | 'spells' | 'hp' | null
  const [tendency, setTendency] = useState(null)
  const [rollMode, setRollMode] = useState('normal') // 'normal' | 'advantage' | 'disadvantage'

  if (!entity) return null

  const nearDeath = getNearDeath(entity)
  if (nearDeath) {
    return (
      <div className="actions" role="status">
        <div className="plate near-death">
          <Glyph name="caveira" size={34} />
          <span>
            <strong>Quase Morte, turno {nearDeath.turns} de {nearDeath.limit}</strong>
            Você está inconsciente e não pode agir.
          </span>
        </div>
      </div>
    )
  }

  const turnBlock = getBlock(entity)
  if (!canEntityAct(entity)) {
    return (
      <div className="actions" role="status">
        <div className="plate near-death">
          <Glyph name="caveira" size={34} />
          <span>
            <strong>{turnBlock.reason}</strong>
            Você não pode agir agora.
          </span>
        </div>
      </div>
    )
  }

  const { hp, maxHp, enr, maxEnr } = entity
  const hpPercent = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0

  const enrPercent = maxEnr > 0 ? Math.max(0, Math.min(100, (enr / maxEnr) * 100)) : 0

  const attrs = getFinalAttributes(entity)
  const launcher = findLauncher(entity, ITEMS_BY_ID)
  const projectiles = listProjectiles(entity, ITEMS_BY_ID)
  const loaded = getLoaded(entity) ?? (launcher ? projectiles[0] ?? null : null)
  const tendencies = toTendencyList(entity.tendencies)

  const updateMe = (changes) => wsSend?.('token_move', { data: { id: entity.tableId || entity.id, changes } })

  const tellTable = (text) => {
    addLog(text)
    wsSend?.('chat_message', { text, timestamp: new Date().toISOString() })
  }

  const roll = (action) => {
    sfx.init()
    sfx.play('dice_roll')
    onAction(action)
  }

  const rollTest = (action) => {
    roll({ ...action, mode: rollMode, tendency })
    setTendency(null)
  }

  const rollAndClose = (action) => {
    roll(action)
    setActiveSubmenu(null)
  }

  const rollAttribute = (attribute) => {
    rollTest({ kind: 'attribute', attribute })
    setActiveSubmenu(null)
  }

  const { stealth } = entity
  const stealthLabel = stealth?.level === 'partial' ? 'Parcialmente oculto' : 'Oculto'
  const stealthTitle = stealth?.active
    ? `${stealthLabel} (${stealth.score})${stealth.needsRetest ? ', role de novo' : ''}`
    : 'Furtividade'

  const leaveStealth = () => {
    updateMe({ stealth: VISIBLE })
    tellTable(`**${playerName}** saiu da furtividade.`)
  }

  // ── Quick HP Adjust ────────────────────────────────────────────────────────
  const adjustHp = (delta) => {
    const nextHp = Math.max(0, Math.min(maxHp, hp + delta))
    if (nextHp === hp) return
    const isHeal = delta > 0
    sfx.init()
    if (isHeal) sfx.play('turn_alert')
    else sfx.play('combat_hit')

    if (wsSend) {
      wsSend('token_move', {
        data: {
          id: entity.tableId || entity.id,
          changes: { hp: nextHp },
        },
      })
      const logText = isHeal
        ? `${playerName} recuperou +${delta} HP (${nextHp}/${maxHp})`
        : `${playerName} sofreu ${delta} HP (${nextHp}/${maxHp})`
      addLog(logText)
      wsSend('chat_message', { text: logText, timestamp: new Date().toISOString() })
    }
  }

  // ── Quick ENR Adjust ───────────────────────────────────────────────────────
  const adjustEnr = (delta) => {
    const nextEnr = Math.max(0, Math.min(maxEnr, enr + delta))
    if (nextEnr === enr) return
    if (wsSend) {
      wsSend('token_move', {
        data: {
          id: entity.tableId || entity.id,
          changes: { enr: nextEnr },
        },
      })
      const logText = `${playerName} ajustou Energia: ${nextEnr}/${maxEnr}`
      addLog(logText)
    }
  }

  // ── Quick Item Use ─────────────────────────────────────────────────────────
  const consumables = getConsumables(entity.inventory)

  const expanded = shown ?? canAct
  const toggleTray = (tray) => setActiveSubmenu(prev => (prev === tray ? null : tray))
  const trayTitles = { vida: 'Vida e energia', mais: 'Mais ações' }

  const rollPlain = (sides) => roll({ kind: 'roll', sides, mode: rollMode })

  return (
    <>
      <button className="plate vitals" onClick={() => toggleTray('vida')} aria-expanded={activeSubmenu === 'vida'} aria-label="Vida e energia">
        <EntityMark entity={{ ...entity, entityType: 'hero' }} size={46} />
        <span>
          <strong>{entity.name}</strong>
          <span className="vital-row">
            <span className="vital-track"><i style={{ width: `${hpPercent}%`, background: 'var(--enemy)' }} /></span>
            {hp}/{maxHp} vida
          </span>
          <span className="vital-row">
            <span className="vital-track"><i style={{ width: `${enrPercent}%`, background: 'var(--hero)' }} /></span>
            {enr}/{maxEnr} energia
          </span>
        </span>
      </button>

      <div className="actions">
        {activeSubmenu && (
          <div className="plate action-tray">
            <div className="tray-head">
              <h2>{trayTitles[activeSubmenu]}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setActiveSubmenu(null)} aria-label="Fechar">
                <Glyph name="fechar" size={16} />
              </button>
            </div>

            {activeSubmenu === 'vida' && [
              { label: 'Vida', value: hp, max: maxHp, change: adjustHp },
              { label: 'Energia', value: enr, max: maxEnr, change: adjustEnr },
            ].map(row => (
              <div key={row.label} className="rail-row">
                <span>{row.label}: <strong style={{ color: 'var(--text-primary)' }}>{row.value} de {row.max}</strong></span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-secondary btn-icon" onClick={() => row.change(-1)} aria-label={`Tirar 1 de ${row.label}`}><Glyph name="min" size={16} /></button>
                  <button className="btn btn-secondary btn-icon" onClick={() => row.change(1)} aria-label={`Somar 1 em ${row.label}`}><Glyph name="mais" size={16} /></button>
                </span>
              </div>
            ))}

            {activeSubmenu === 'mais' && (
              <>
                <div className="segmented" role="group" aria-label="Modo da rolagem">
                  {[['normal', 'Normal'], ['advantage', 'Vantagem'], ['disadvantage', 'Desvantagem']].map(([id, label]) => (
                    <button key={id} className={rollMode === id ? 'is-on' : ''} aria-pressed={rollMode === id} onClick={() => setRollMode(id)}>{label}</button>
                  ))}
                </div>
                <div className="segmented" role="group" aria-label="Testes de atributo">
                  {ATTRIBUTES.map(attr => {
                    const bonus = getBonus(attrs[attr.key] ?? 0)
                    return (
                      <button key={attr.key} onClick={() => rollAttribute(attr.key)} title={`Testar ${attr.name}`}>
                        {attr.abbr} {bonus >= 0 ? `+${bonus}` : bonus}
                      </button>
                    )
                  })}
                </div>
                <div className="tray-grid">
                  <button className="rail-choice" onClick={() => roll({ kind: 'move' })}><Glyph name="passos" /> Mover (1d4)</button>
                  <button className="rail-choice" onClick={() => rollAndClose({ kind: 'travel' })}><Glyph name="mapa" /> <span>Viajar (1d4)<small>Quilômetros no dia</small></span></button>
                  <button className="rail-choice" onClick={() => rollPlain(4)}><Glyph name="d4" /> Rolar 1d4</button>
                  {onOpenCombat && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenCombat() }}><Glyph name="alvo" /> <span>Ataque completo<small>O VTT rola a defesa</small></span></button>}
                  {onOpenHotbar && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenHotbar() }}><Glyph name="comando" /> Atalhos (1 a 9)</button>}
                </div>
                {tendencies.length > 0 && (
                  <>
                    <h2 style={{ fontSize: '1.3rem' }}>Tendências</h2>
                    <p>Se o teste combina com uma delas, marque antes de rolar para ter Vantagem.</p>
                    <div className="segmented" role="group" aria-label="Tendência do próximo teste">
                      {tendencies.map(id => (
                        <button key={id} className={tendency === id ? 'is-on' : ''} aria-pressed={tendency === id} onClick={() => setTendency(tendency === id ? null : id)}>{getTendencyName(id)}</button>
                      ))}
                    </div>
                  </>
                )}
                <h2 style={{ fontSize: '1.3rem' }}>Investigar</h2>
                <InvestigationTray onInvestigate={(id, attribute) => rollTest({ kind: 'investigate', id, attribute })} />
                {projectiles.length > 0 && (
                  <>
                    <h2 style={{ fontSize: '1.3rem' }}>Projétil</h2>
                    <div className="tray-grid">
                      {projectiles.map(option => (
                        <button key={option.id} className={`rail-choice ${loaded?.id === option.id ? 'is-on' : ''}`} aria-pressed={loaded?.id === option.id} onClick={() => updateMe({ projectile: entity.projectile?.id === option.id ? null : option })}>
                          <Glyph name="distancia" /> <span>{option.name}<small>{option.damage}, {option.quantity} na mochila</small></span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <h2 style={{ fontSize: '1.3rem' }}>{stealthTitle}</h2>
                <div className="tray-grid">
                  {STEALTH_MODES.map(mode => (
                    <button key={mode.id} className={`rail-choice ${stealth?.active && stealth.mode === mode.id ? 'is-on' : ''}`} onClick={() => rollTest({ kind: 'stealth', id: mode.id })} title={mode.hint}>
                      <Glyph name="fantasma" /> <span>{mode.label}<small>1d20 + {mode.attribute.toUpperCase()}</small></span>
                    </button>
                  ))}
                  {stealth?.active && <button className="rail-choice" onClick={leaveStealth}><Glyph name="fechar" /> Sair da furtividade</button>}
                </div>
                <h2 style={{ fontSize: '1.3rem' }}>Usar um item</h2>
                <div className="tray-grid">
                  {consumables.length === 0 && <p>Você não tem consumíveis na mochila.</p>}
                  {consumables.map(item => (
                    <button key={item.id} className="rail-choice" onClick={() => rollAndClose({ kind: 'item', itemId: item.id })} title={findCatalogItem(item, BASE_ITEMS)?.description['pt-br'] || ''}>
                      <FlaskConical size={20} />
                      <span>{item.name}<small>{item.quantity ?? 1} na mochila</small></span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {expanded && targetId != null && (
          <div className="plate target-plate">
            <Glyph name="alvo" size={16} color="var(--enemy)" />
            <strong>{targetName}</strong>
            {targetDistance != null && <span>{targetDistance.toFixed(1).replace('.', ',')} m</span>}
            {targetCover && targetCover.coverType !== 'none' && <span>{targetCover.label}</span>}
          </div>
        )}

        {expanded ? (
          <div className="actions-main">
            <button className="action" onClick={() => rollTest({ kind: 'attack', attackType: 'melee', targetId })}><Glyph name="corpo" size={24} /> Corpo a corpo</button>
            <button className="action" onClick={() => rollTest({ kind: 'attack', attackType: 'ranged', targetId })}><Glyph name="distancia" size={24} /> À distância</button>
            <button className="die-button" onClick={() => rollPlain(20)} aria-label="Rolar 1d20"><Glyph name="d20" size={34} />Rolar</button>
            <button className="action" onClick={() => { setActiveSubmenu(null); onOpenSkills() }}><Glyph name="magia" size={24} /> Habilidades</button>
            <button className={`action ${activeSubmenu === 'mais' ? 'is-on' : ''}`} aria-expanded={activeSubmenu === 'mais'} onClick={() => toggleTray('mais')}><Glyph name="mais" size={24} /> Mais</button>
          </div>
        ) : null}
        <button
          className="plate actions-toggle"
          aria-expanded={expanded}
          onClick={() => { setShown(!expanded); setActiveSubmenu(null) }}
        >
          <Glyph name={expanded ? 'abaixo' : 'acima'} size={14} /> {expanded ? 'Esconder ações' : 'Minhas ações'}
        </button>
      </div>
    </>
  )
}
