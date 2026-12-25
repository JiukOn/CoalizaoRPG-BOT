/* DashboardPage.jsx — Main landing page with summary cards and quick actions */
import { useState, useEffect } from 'react'
import {
  Map, Users, Skull, Zap, Swords, BookOpen,
  Dices, Shield, Heart, Star, Trophy, Compass,
  Undo2, Redo2, Sparkles
} from '@shared/icons/index.jsx'
import { db } from '../services/database.js'
import BASE_EFFECTS from '@data/effects/index.js'
import MasterToolsPanel from '../components/campaign/MasterToolsPanel.jsx'
import NpcQuickGeneratorModal from '../components/entities/NpcQuickGeneratorModal.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { useUndoStack, useUndoKeyboard } from '@shared/hooks/useUndoStack.js'
import { generateUUID } from '@shared/utils/uuid.js'

const QUICK_STATS = [
  { icon: Users, label: 'Heroes', color: '#9bbf74', table: 'characters' },
  { icon: Skull, label: 'Creatures', color: '#e4573d', table: 'creatures' },
  { icon: Zap, label: 'Abilities', color: '#dcb765', table: 'abilities' },
  { icon: Swords, label: 'Items', color: '#7cc2ab', table: 'items' },
  { icon: Shield, label: 'NPCs', color: '#b98ba6', table: 'npcs' },
  { icon: Map, label: 'Maps', color: '#9bbf74', table: 'maps' },
]

const TIPS = [
  'Use Ctrl+D for a quick D20 roll.',
  'Right-click a token for quick options.',
  'Export your campaign frequently as a backup.',
  'The Coalizao system only uses D20 and D4.',
  'Tendencies grant an Advantage die in related checks.',
  'Activate a character\'s Aura by clicking the aura icon on their sheet.',
  'Attribute bonus is +1 for every 5 final points.',
]

export default function DashboardPage({ onSelectEntity, onEntityContextMenu, tableEntities = [], setTableEntities, onUpdateTableEntity }) {
  const { t } = useLanguage()
  const [counts, setCounts] = useState({})
  const [tipIndex, setTipIndex] = useState(0)
  // Effects System State
  const [addingEffectTo, setAddingEffectTo] = useState(null)
  const [effectSelectValue, setEffectSelectValue] = useState('')
  const [effectDurationValue, setEffectDurationValue] = useState(3)
  const [generatorModalOpen, setGeneratorModalOpen] = useState(false)

  const { undo, redo, push, canUndo, canRedo } = useUndoStack({
    onUndo: (state) => {
      if (state.type === 'table_update') setTableEntities?.(state.inverse)
    },
    onRedo: (state) => {
      if (state.type === 'table_update') setTableEntities?.(state.data)
    }
  })

  useUndoKeyboard(undo, redo)

  // Flatten effects for the select dropdown
  const allEffects = Object.values(BASE_EFFECTS).flat()

  const handleAddEffect = (tableId) => {
    if (!effectSelectValue) return
    const eff = allEffects.find(e => e.id === effectSelectValue)
    if (!eff) return

    setTableEntities?.(prev => {
      const next = prev.map(ent => {
        if (ent.tableId !== tableId) return ent
        const newEffects = [...(ent.effects || []), { id: eff.id, name: eff.name, duration: parseInt(effectDurationValue) || 1 }]
        return { ...ent, effects: newEffects }
      })
      push({ type: 'table_update', description: 'Add effect', inverse: prev, data: next })
      return next
    })
    setAddingEffectTo(null)
    setEffectSelectValue('')
    setEffectDurationValue(3)
  }

  const updateEffectDuration = (tableId, effectIdx, delta) => {
    setTableEntities?.(prev => {
      const next = prev.map(ent => {
        if (ent.tableId !== tableId) return ent
        const newEffects = [...(ent.effects || [])]
        newEffects[effectIdx] = { ...newEffects[effectIdx], duration: Math.max(0, newEffects[effectIdx].duration + delta) }
        return { ...ent, effects: newEffects }
      })
      push({ type: 'table_update', description: 'Update effect duration', inverse: prev, data: next })
      return next
    })
  }

  const removeEffect = (tableId, effectIdx) => {
    setTableEntities?.(prev => {
      const next = prev.map(ent => {
        if (ent.tableId !== tableId) return ent
        const newEffects = [...(ent.effects || [])]
        newEffects.splice(effectIdx, 1)
        return { ...ent, effects: newEffects }
      })
      push({ type: 'table_update', description: 'Remove effect', inverse: prev, data: next })
      return next
    })
  }

  useEffect(() => {
    async function loadCounts() {
      try {
        const results = {}
        for (const stat of QUICK_STATS) {
          try {
            const table = db[stat.table]
            if (table) {
              results[stat.label] = await table.count()
            } else {
              results[stat.label] = 0
            }
          } catch {
            results[stat.label] = 0
          }
        }
        setCounts(results)
      } catch {
        // DB not ready yet
      }
    }
    loadCounts()
  }, [])

  useEffect(() => {
    const interval = setInterval(() => {
      setTipIndex(prev => (prev + 1) % TIPS.length)
    }, 8000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="dashboard-page">
      {/* Welcome banner */}
      <div className="dashboard-banner">
        <div className="dashboard-banner-content">
          <h1 className="dashboard-title">VTT Coalizao</h1>
          <p className="dashboard-subtitle">Virtual Tabletop for the Coalizao RPG System</p>
          <div className="dashboard-tip">{TIPS[tipIndex]}</div>
        </div>
        <div className="dashboard-banner-decoration">
          <div className="orb orb-1"></div>
          <div className="orb orb-2"></div>
          <div className="orb orb-3"></div>
        </div>
      </div>

      {/* Quick stats cards */}
      <div className="dashboard-stats-grid">
        {QUICK_STATS.map(stat => {
          const Icon = stat.icon
          const count = counts[stat.label] ?? '—'
          return (
            <div key={stat.label} className="dashboard-stat-card" style={{ '--stat-color': stat.color }}>
              <div className="stat-card-icon">
                <Icon size={24} />
              </div>
              <div className="stat-card-info">
                <span className="stat-card-value">{count}</span>
                <span className="stat-card-label">{stat.label}</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Quick actions */}
      <div className="dashboard-section">
        <h3 className="dashboard-section-title">Quick Actions</h3>
        <div className="dashboard-actions-grid">
          <button className="dashboard-action-btn">
            <Dices size={20} />
            <span>Roll D20</span>
          </button>
          <button className="dashboard-action-btn">
            <Users size={20} />
            <span>New Hero</span>
          </button>
          <button className="dashboard-action-btn">
            <Skull size={20} />
            <span>New Creature</span>
          </button>
          <button className="dashboard-action-btn" onClick={() => setGeneratorModalOpen(true)} style={{ borderColor: 'var(--accent-primary)' }}>
            <Sparkles size={20} style={{ color: 'var(--accent-primary)' }} />
            <span>Gerador Rápido</span>
          </button>
          <button className="dashboard-action-btn">
            <Trophy size={20} />
            <span>Roll Initiative</span>
          </button>
          <button className="dashboard-action-btn">
            <BookOpen size={20} />
            <span>New Session</span>
          </button>
        </div>
      </div>

      {/* Table Entities (Initiative Tracker / Active Combatants) */}
      {tableEntities.length > 0 && (
        <div className="dashboard-section" style={{ border: '1px solid var(--border-color)', padding: 'var(--space-md)', borderRadius: 2, background: 'var(--bg-secondary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 className="dashboard-section-title" style={{ margin: 0 }}>Combat Table (Initiative Tracker)</h3>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn btn-icon btn-sm" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)"><Undo2 size={16} /></button>
              <button className="btn btn-icon btn-sm" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)"><Redo2 size={16} /></button>
              <button 
                className="btn btn-sm btn-primary" 
                onClick={() => {
                  setTableEntities?.(prev => {
                    const next = [...prev].sort((a, b) => (Number(b.initiative) || 0) - (Number(a.initiative) || 0))
                    push({ type: 'table_update', description: 'Sort initiative', inverse: prev, data: next })
                    return next
                  })
                }}
              >
                Sort Initiative
              </button>
              <button className="btn btn-sm btn-secondary" onClick={() => setTableEntities?.(prev => { push({ type: 'table_update', description: 'Clear table', inverse: prev, data: [] }); return []; })}>Clear Table</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', padding: '12px 0' }}>
            {tableEntities.map(entity => (
              <div 
                key={entity.tableId}
                className="entity-card" 
                style={{ width: 160, flexShrink: 0, padding: 8, display: 'flex', flexDirection: 'column', gap: '6px' }}
                onContextMenu={(e) => onEntityContextMenu?.(e, entity)}
              >
                <div style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => onSelectEntity?.(entity)}>
                  <div className="entity-avatar" style={{ margin: '0 auto 8px auto', fontSize: '1.2rem', width: 40, height: 40, backgroundImage: entity.avatar ? `url(${entity.avatar})` : 'none', backgroundSize: 'cover' }}>
                    {!entity.avatar && (entity.name ? entity.name[0] : '?')}
                  </div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }} className="line-clamp-1">{entity.name}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{entity.type || entity.class || entity.category}</div>
                </div>
                
                {/* Tracker Inputs */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', marginTop: '4px' }}>
                  <label style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>INIC</span>
                    <input 
                      className="input" 
                      style={{ padding: '2px 4px', fontSize: '0.82rem', height: '24px' }}
                      type="number" 
                      value={entity.initiative || ''} 
                      onChange={(e) => {
                        const val = e.target.value
                        setTableEntities?.(prev => {
                          const next = prev.map(ent => ent.tableId === entity.tableId ? { ...ent, initiative: val } : ent)
                          push({ type: 'table_update', description: 'Update initiative', inverse: prev, data: next })
                          return next
                        })
                      }} 
                    />
                  </label>
                  <label style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column' }}>
                    <span style={{ color: '#e4573d' }}>HP</span>
                    <input 
                      className="input" 
                      style={{ padding: '2px 4px', fontSize: '0.82rem', height: '24px', borderColor: '#e4573d55' }}
                      type="text" 
                      value={entity.hp || ''} 
                      onChange={(e) => {
                        const val = e.target.value
                        setTableEntities?.(prev => {
                          const next = prev.map(ent => ent.tableId === entity.tableId ? { ...ent, hp: val } : ent)
                          push({ type: 'table_update', description: 'Update HP', inverse: prev, data: next })
                          return next
                        })
                      }} 
                    />
                  </label>
                  <label style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column' }}>
                    <span style={{ color: '#7cc2ab' }}>DP</span>
                    <input 
                      className="input" 
                      style={{ padding: '2px 4px', fontSize: '0.82rem', height: '24px', borderColor: '#7cc2ab55' }}
                      type="text" 
                      value={entity.dp || ''} 
                      onChange={(e) => {
                        const val = e.target.value
                        setTableEntities?.(prev => {
                          const next = prev.map(ent => ent.tableId === entity.tableId ? { ...ent, dp: val } : ent)
                          push({ type: 'table_update', description: 'Update DP', inverse: prev, data: next })
                          return next
                        })
                      }} 
                    />
                  </label>
                  <label style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column' }}>
                    <span style={{ color: '#dcb765' }}>AURA</span>
                    <input 
                      className="input" 
                      style={{ padding: '2px 4px', fontSize: '0.82rem', height: '24px', borderColor: '#dcb76555' }}
                      type="text" 
                      value={entity.aura || ''} 
                      onChange={(e) => {
                        const val = e.target.value
                        setTableEntities?.(prev => {
                          const next = prev.map(ent => ent.tableId === entity.tableId ? { ...ent, aura: val } : ent)
                          push({ type: 'table_update', description: 'Update aura', inverse: prev, data: next })
                          return next
                        })
                      }} 
                    />
                  </label>
                </div>

                {/* Effects System */}
                <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {entity.effects?.map((eff, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-tertiary)', borderRadius: 2, fontSize: '0.82rem', padding: '2px 4px', border: '1px solid var(--border-subtle)', width: '100%', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }} className="line-clamp-1">{t(eff.name)}</span>
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <button className="btn btn-ghost" style={{ padding: 0, width: 14, height: 14, minHeight: 0 }} onClick={() => updateEffectDuration(entity.tableId, idx, -1)}>-</button>
                        <span style={{ fontFamily: 'var(--font-mono)', minWidth: 10, textAlign: 'center' }}>{eff.duration}</span>
                        <button className="btn btn-ghost" style={{ padding: 0, width: 14, height: 14, minHeight: 0 }} onClick={() => updateEffectDuration(entity.tableId, idx, 1)}>+</button>
                        <button className="btn btn-ghost" style={{ padding: 0, width: 14, height: 14, minHeight: 0, marginLeft: '4px', color: '#e4573d' }} onClick={() => removeEffect(entity.tableId, idx)} aria-label="Remover efeito"><X size={12} /></button>
                      </div>
                    </div>
                  ))}
                </div>

                {addingEffectTo === entity.tableId ? (
                  <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '4px', background: 'var(--bg-tertiary)', padding: '6px', borderRadius: 2, border: '1px solid var(--border-subtle)' }}>
                    <select className="input" style={{ fontSize: '0.82rem', padding: '2px 4px', height: '24px' }} value={effectSelectValue} onChange={e => setEffectSelectValue(e.target.value)}>
                      <option value="">Selecione...</option>
                      {allEffects.map(e => <option key={e.id} value={e.id}>{t(e.name)}</option>)}
                    </select>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <input className="input" type="number" style={{ width: '40px', fontSize: '0.82rem', padding: '2px', height: '24px' }} value={effectDurationValue} onChange={e => setEffectDurationValue(e.target.value)} title="Duração (Turnos)" />
                      <button className="btn btn-primary" style={{ flex: 1, padding: '2px', fontSize: '0.82rem', height: '24px', minHeight: 0 }} onClick={() => handleAddEffect(entity.tableId)}>Add</button>
                      <button className="btn btn-ghost" style={{ flex: 1, padding: '2px', fontSize: '0.82rem', height: '24px', minHeight: 0 }} onClick={() => setAddingEffectTo(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <button className="btn btn-ghost btn-sm" style={{ width: '100%', fontSize: '0.82rem', marginTop: '4px', padding: '2px', minHeight: '24px' }} onClick={() => setAddingEffectTo(entity.tableId)}>
                    + Efeito
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Master Tools: Investigation, Stealth, Rest */}
      <MasterToolsPanel tableEntities={tableEntities} onUpdateTableEntity={onUpdateTableEntity} />

      {/* System info card */}
      <div className="dashboard-section">
        <h3 className="dashboard-section-title">Sistema Coalizão — Referência Rápida</h3>
        <div className="dashboard-reference-grid">
          <div className="reference-card">
            <h4>Dados</h4>
            <p>Apenas <strong>D20</strong> (testes) e <strong>D4</strong> (efeitos/dano).</p>
            <div className="reference-table">
              <div className="ref-row ref-critical">20: Crítico</div>
              <div className="ref-row ref-good">13-19: Bom</div>
              <div className="ref-row ref-normal">10-12: Normal</div>
              <div className="ref-row ref-bad">2-9: Ruim</div>
              <div className="ref-row ref-disaster">1: Desastre</div>
            </div>
          </div>
          <div className="reference-card">
            <h4>Combate</h4>
            <p>Turno: <strong>Ação Principal</strong> + <strong>Cognitiva</strong> + <strong>Movimento</strong>.</p>
            <ul className="reference-list">
              <li>Corpo a corpo: 1d20 + FRC</li>
              <li>Distância: 1d20 + PRE</li>
              <li>Mágico: 1d20 + ENR</li>
              <li>Esquiva: 1d20 + DEX</li>
            </ul>
          </div>
          <div className="reference-card">
            <h4>Atributos</h4>
            <p>8 atributos, bônus = <strong>⌊valor/5⌋</strong>.</p>
            <div className="attribute-chips">
              <span className="attr-chip">VIT</span>
              <span className="attr-chip">DEX</span>
              <span className="attr-chip">CRM</span>
              <span className="attr-chip">FRC</span>
              <span className="attr-chip">INT</span>
              <span className="attr-chip">RES</span>
              <span className="attr-chip">PRE</span>
              <span className="attr-chip">ENR</span>
            </div>
          </div>
        </div>
      </div>

      {generatorModalOpen && (
        <NpcQuickGeneratorModal
          isOpen={generatorModalOpen}
          onClose={() => setGeneratorModalOpen(false)}
          onAddEntity={(npc) => {
            const tableEntity = {
              ...npc,
              tableId: generateUUID(),
              initiative: Math.floor(Math.random() * 20) + 1 + Math.floor(((npc.attributes?.dex || 10) - 10) / 2),
            }
            if (setTableEntities) {
              setTableEntities(prev => {
                const next = [...prev, tableEntity]
                setTimeout(() => {
                  push({ type: 'table_update', description: 'Add quick NPC', inverse: prev, data: next })
                }, 0)
                return next
              })
            }
          }}
        />
      )}
    </div>
  )
}
