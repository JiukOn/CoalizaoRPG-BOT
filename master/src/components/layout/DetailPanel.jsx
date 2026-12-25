/* DetailPanel.jsx — Right panel showing selected entity details */
import { getMaxHp } from '@shared/utils/attributeRules.js'
import { useState, useEffect } from 'react'
import { X, Heart, Shield, Zap, Swords, User, Eye, Activity, ScrollText } from '@shared/icons/index.jsx'
import { Panel } from '@shared/components/Panels.jsx'
import { BASE_ITEMS } from '@data/items/index.js'
import EquipmentWear from '@client/master/EquipmentWear.tsx'
import StealthControls from '@client/master/StealthControls.tsx'
import EffectManager from '../effects/EffectManager.jsx'
import NPCSheet from '../entities/NPCSheet.jsx'
import CreatureSheet from '../entities/CreatureSheet.jsx'
import { useLanguage } from '../../context/LanguageContext.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { getClassName, getPersonalityName, getSpeciesName } from '@shared/utils/catalogNames.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'

const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

const ATTR_LABELS = {
  vit: 'VIT', dex: 'DEX', crm: 'CRM', frc: 'FRC',
  int: 'INT', res: 'RES', pre: 'PRE', enr: 'ENR',
}

const SPECIAL_POINTS = [
  { key: 'stylePoint', label: 'Ponto de Estilo', hint: 'Por interpretar bem. Dá Vantagem a um alvo próximo e se perde no fim do arco.' },
  { key: 'creativityPoint', label: 'Ponto de Criatividade', hint: 'Por resolver algo de forma criativa. Dá Desvantagem ao alvo e se perde no fim da próxima batalha.' },
]

function getBonus(val) {
  const n = parseInt(val) || 0
  return Math.floor(n / 5)
}

function DetailFrame({ floating, title, onClose, children }) {
  if (floating) {
    return <Panel id="ficha" title={title} icon="ficha" width={390}>{children}</Panel>
  }
  return (
    <aside className="detail-column">
      <div className="panel-head">
        <h2>{title}</h2>
        <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar detalhes">
          <X size={18} />
        </button>
      </div>
      <div className="panel-body">{children}</div>
    </aside>
  )
}

export default function DetailPanel({ floating = false, onClose, entity, onAddToTable, tableEntities = [], onUpdateTableEntity, onLog }) {
  const { t } = useLanguage()
  const [activeTab, setActiveTab] = useState('info')

  useEffect(() => {
    if (entity) {
      const defaultTab = (entity.entityType === 'npc' || entity.entityType === 'creature') ? 'ficha' : 'info'
      queueMicrotask(() => setActiveTab(defaultTab))
    }
  }, [entity])

  // Find if entity is currently on the table (for effects tab)
  const tableEntity = entity
    ? (tableEntities.find(e => e.tableId === entity.tableId || e.id === entity.id) ?? entity)
    : null

  const activeEffects = tableEntity?.effects || []

  const removeEffect = (index) => {
    if (!tableEntity || !onUpdateTableEntity) return
    const updated = activeEffects.filter((_, i) => i !== index)
    onUpdateTableEntity(tableEntity.tableId || tableEntity.id, { effects: updated })
  }

  const applyEffect = (effect) => {
    if (!tableEntity || !onUpdateTableEntity) return
    // Don't add duplicates
    if (activeEffects.some(e => e.id === effect.id)) return
    onUpdateTableEntity(tableEntity.tableId || tableEntity.id, {
      effects: [...activeEffects, effect],
    })
  }

  const applyMomentTest = (effects, message) => {
    onUpdateTableEntity(tableEntity.tableId || tableEntity.id, { effects })
    onLog?.(`${getI18nText(tableEntity.name)}: ${message}`)
  }

  const hasSheet = entity?.entityType === 'npc' || entity?.entityType === 'creature'
  const tabs = hasSheet ? ['ficha', 'efeitos'] : ['info', 'atributos', 'efeitos']
  const tabLabels = {
    ficha: 'Ficha',
    info: 'Info',
    atributos: 'Atributos',
    efeitos: `Efeitos${activeEffects.length > 0 ? ` (${activeEffects.length})` : ''}`,
  }

  return (
    <DetailFrame floating={floating} title={t(entity?.name) || 'Detalhes'} onClose={onClose}>
          {entity ? (
            <>
              {/* Tab bar */}
              <div style={{ display: 'flex', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
                {tabs.map(tab => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    style={{
                      flex: 1,
                      padding: '6px 4px',
                      fontSize: '0.82rem',
                      fontWeight: activeTab === tab ? 700 : 400,
                      background: 'none',
                      border: 'none',
                      borderBottom: `2px solid ${activeTab === tab ? 'var(--accent-primary)' : 'transparent'}`,
                      color: activeTab === tab ? 'var(--accent-primary)' : 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {tabLabels[tab]}
                  </button>
                ))}
              </div>

              <div style={{ paddingTop: 14 }}>
                {tableEntity?.tableId && onUpdateTableEntity && activeTab !== 'efeitos' && (
                  <section style={{ marginBottom: 14 }}>
                    <h4 style={{ margin: '0 0 6px' }}>Furtividade</h4>
                    <StealthControls key={tableEntity.tableId} entity={tableEntity} others={tableEntities} onUpdate={onUpdateTableEntity} onLog={onLog} />
                  </section>
                )}

                {/* FICHA TAB — full NPCSheet or CreatureSheet */}
                {activeTab === 'ficha' && (
                  entity?.entityType === 'npc'
                    ? <NPCSheet npc={entity} />
                    : <CreatureSheet creature={entity} />
                )}

                {/* INFO TAB */}
                {activeTab === 'info' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                      <EntityMark entity={entity} size={56} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '1.1rem' }}>{getI18nText(entity.name)}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          {[getClassName(entity.classId || entity.class) || getI18nText(entity.type), entity.level && `Nível ${entity.level}`].filter(Boolean).join(', ')}
                        </div>
                      </div>
                    </div>

                    <div className="divider" />

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                      {entity.species && (
                        <div className="detail-info-row">
                          <span className="stat-label">Espécie</span>
                          <span style={{ fontSize: '0.85rem' }}>{getSpeciesName(entity.species)}</span>
                        </div>
                      )}
                      {entity.personality && (
                        <div className="detail-info-row">
                          <span className="stat-label">Personalidade</span>
                          <span style={{ fontSize: '0.85rem' }}>{getPersonalityName(entity.personality)}</span>
                        </div>
                      )}
                      {entity.size && (
                        <div className="detail-info-row">
                          <span className="stat-label">Tamanho</span>
                          <span style={{ fontSize: '0.85rem' }}>{getI18nText(entity.size)}</span>
                        </div>
                      )}
                      {entity.behavior && (
                        <div className="detail-info-row">
                          <span className="stat-label">Comportamento</span>
                          <span style={{ fontSize: '0.85rem' }}>{getI18nText(entity.behavior)}</span>
                        </div>
                      )}
                      {entity.element && entity.element !== '—' && (
                        <div className="detail-info-row">
                          <span className="stat-label">Elemento</span>
                          <span className="badge badge-accent">{entity.element}</span>
                        </div>
                      )}
                      {(entity.hp != null || entity.vitMax != null) && (
                        <div className="detail-info-row">
                          <span className="stat-label">HP</span>
                          <span style={{ fontSize: '0.85rem', color: 'var(--color-success)' }}>
                            {entity.hp ?? '?'} / {getMaxHp(entity)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="divider" />

                    {tableEntity?.tableId && onUpdateTableEntity && (
                      <fieldset className="flex-col gap-xs" style={{ display: 'flex', border: 'none', padding: 0, margin: 0 }}>
                        {SPECIAL_POINTS.map(point => (
                          <label key={point.key} className="flex items-center gap-sm" title={point.hint}>
                            <input
                              type="checkbox"
                              checked={Boolean(tableEntity[point.key])}
                              onChange={e => onUpdateTableEntity(tableEntity.tableId, { [point.key]: e.target.checked })}
                            />
                            {point.label}
                          </label>
                        ))}
                      </fieldset>
                    )}

                    {tableEntity?.tableId && onUpdateTableEntity && (
                      <EquipmentWear entity={tableEntity} itemsById={ITEMS_BY_ID} onUpdate={onUpdateTableEntity} onLog={onLog} />
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
                      <button className="btn btn-secondary btn-sm w-full" onClick={() => onAddToTable?.(entity)}>
                        <Swords size={14} /> Adicionar ao Mapa
                      </button>
                    </div>
                  </div>
                )}

                {/* ATRIBUTOS TAB */}
                {activeTab === 'atributos' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                    {entity.attributes ? (
                      Object.entries(ATTR_LABELS).map(([key, label]) => {
                        const val = entity.attributes[key] ?? 0
                        const bonus = getBonus(val)
                        return (
                          <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', minWidth: 32 }}>{label}</span>
                            <div style={{ flex: 1, height: 6, background: 'var(--bg-tertiary)', borderRadius: 2, overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, (val / 20) * 100)}%`, height: '100%', background: 'var(--accent-primary)', borderRadius: 2 }} />
                            </div>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', minWidth: 20, textAlign: 'right' }}>{val}</span>
                            <span style={{ fontSize: '0.82rem', color: bonus >= 0 ? 'var(--color-success)' : 'var(--color-danger)', minWidth: 28, textAlign: 'right' }}>
                              {bonus >= 0 ? `+${bonus}` : bonus}
                            </span>
                          </div>
                        )
                      })
                    ) : (
                      // Flat attribute structure (creatures/NPCs)
                      Object.entries(ATTR_LABELS).map(([key, label]) => {
                        const val = entity[key] ?? 0
                        const bonus = getBonus(val)
                        if (!val) return null
                        return (
                          <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', minWidth: 32 }}>{label}</span>
                            <div style={{ flex: 1, height: 6, background: 'var(--bg-tertiary)', borderRadius: 2, overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, (val / 20) * 100)}%`, height: '100%', background: 'var(--accent-primary)', borderRadius: 2 }} />
                            </div>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', minWidth: 20, textAlign: 'right' }}>{val}</span>
                            <span style={{ fontSize: '0.82rem', color: bonus >= 0 ? 'var(--color-success)' : 'var(--color-danger)', minWidth: 28, textAlign: 'right' }}>
                              {bonus >= 0 ? `+${bonus}` : bonus}
                            </span>
                          </div>
                        )
                      })
                    )}
                    {!entity.attributes && !Object.keys(ATTR_LABELS).some(k => entity[k]) && (
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', textAlign: 'center', marginTop: 16 }}>
                        Sem atributos registrados.
                      </div>
                    )}
                  </div>
                )}

                {/* EFEITOS TAB */}
                {activeTab === 'efeitos' && (
                  <EffectManager
                    entity={tableEntity}
                    onMomentTest={onUpdateTableEntity ? applyMomentTest : undefined}
                    activeEffects={activeEffects}
                    onApplyEffect={onUpdateTableEntity ? applyEffect : undefined}
                    onRemoveEffect={onUpdateTableEntity ? removeEffect : undefined}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <div style={{ paddingTop: 14 }}>
                <div className="empty-state">
                  <div className="empty-state-icon"><User size={24} /></div>
                  <p className="empty-state-text" style={{ fontSize: '0.82rem' }}>
                    Selecione uma entidade para ver seus detalhes.
                  </p>
                </div>
              </div>
            </>
          )}
    </DetailFrame>
  )
}
