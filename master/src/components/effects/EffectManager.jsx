import { useState, useMemo, useCallback } from 'react'
import { Plus, X, Clock } from '@shared/icons/index.jsx'
import { BASE_EFFECTS } from '@data/effects/index.js'
import { BASE_ITEMS } from '@data/items/index.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { MOMENT_TESTS, NARRATED, WITHOUT_RULE, triggerMomentTest } from '@rules/effects.ts'
import { useLanguage } from '../../context/LanguageContext.jsx'

const CAT_LABELS = {
  psicologicosAtivos:  'Psicológicos Ativos',
  psicologicosPassivos:'Psicológicos Passivos',
  doencas:             'Doenças',
  condicoes:           'Condições',
  maldicoes:           'Maldições',
  efeitosUnicos:       'Efeitos Únicos',
}

const CAT_COLORS = {
  psicologicosAtivos:  '#b98ba6',
  psicologicosPassivos:'#b98ba6',
  doencas:             '#e4573d',
  condicoes:           '#dcb765',
  maldicoes:           '#d98a4e',
  efeitosUnicos:       '#7cc2ab',
}

const POISONS = BASE_ITEMS.filter(item => item.type === 'Veneno' && item.damage)

function manualNote(id) {
  if (WITHOUT_RULE.includes(id)) return 'Sem regra definida nos arquivos: o Mestre aplica à mão.'
  return NARRATED.includes(id) ? 'O Mestre aplica na narração.' : ''
}

export default function EffectManager({ entity, activeEffects = [], onApplyEffect, onRemoveEffect, onMomentTest }) {
  const { t } = useLanguage()
  const [activeCategory, setActiveCategory] = useState('condicoes')
  const [turns, setTurns] = useState('')
  const [poisonId, setPoisonId] = useState(POISONS[0]?.id ?? '')

  const categorized = useMemo(() => {
    const result = {}
    Object.entries(BASE_EFFECTS).forEach(([cat, list]) => {
      result[cat] = list
    })
    return result
  }, [])

  const activeEffectIds = useMemo(() => new Set(activeEffects.map(e => e.id)), [activeEffects])

  const handleApply = useCallback((effect) => {
    const poison = effect.id === 'poisoned' ? POISONS.find(item => item.id === poisonId) : null
    onApplyEffect?.({
      ...effect,
      turnsRemaining: turns === '' ? null : turns,
      turnsActive: 0,
      appliedAt: Date.now(),
      ...(poison ? { damage: poison.damage } : {}),
    })
  }, [onApplyEffect, turns, poisonId])

  const handleMomentTest = (id) => {
    const result = triggerMomentTest(entity, id)
    if (result) onMomentTest?.(result.effects, result.message)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Active effects */}
      {activeEffects.length > 0 && (
        <div>
          <h4 style={{ fontSize: '0.82rem', color: 'var(--text-muted)', letterSpacing: '0.5px', marginBottom: 8 }}>Efeitos Ativos</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {activeEffects.map((eff, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
                  borderRadius: 2, padding: '4px 8px', fontSize: '0.82rem',
                }}
              >
                <Clock size={11} style={{ color: 'var(--color-warning)' }} />
                <span style={{ color: 'var(--text-primary)' }}>{t(eff.name)}</span>
                {eff.turnsRemaining != null && (
                  <span style={{ color: 'var(--color-warning)', fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>{eff.turnsRemaining}t</span>
                )}
                {onMomentTest && MOMENT_TESTS[eff.id] && (
                  <button className="btn btn-xs btn-secondary" onClick={() => handleMomentTest(eff.id)}>{MOMENT_TESTS[eff.id].label}</button>
                )}
                <button
                  aria-label={`Remover ${t(eff.name)}`}
                  onClick={() => onRemoveEffect?.(idx)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-danger)', padding: 0, display: 'flex' }}
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category tabs */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {Object.keys(categorized).map(cat => (
          <button
            key={cat}
            className={`btn btn-sm ${activeCategory === cat ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveCategory(cat)}
            style={activeCategory === cat ? {} : { borderColor: CAT_COLORS[cat], color: CAT_COLORS[cat] }}
          >
            {CAT_LABELS[cat] || cat}
          </button>
        ))}
      </div>

      {/* Turn count selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
        <label htmlFor="duracao-efeito" style={{ color: 'var(--text-muted)' }}>Duração em turnos (vazio dura até sair):</label>
        <input
          id="duracao-efeito"
          type="number"
          className="input"
          value={turns}
          onChange={e => setTurns(e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value) || 1))}
          min={1}
          max={99}
          style={{ width: 60, padding: '4px 8px', textAlign: 'center' }}
        />
      </div>

      {/* Effects list for active category */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {(categorized[activeCategory] || []).map(effect => {
          const alreadyActive = activeEffectIds.has(effect.id)
          const color = CAT_COLORS[activeCategory] || 'var(--accent-primary)'
          return (
            <div
              key={effect.id}
              style={{
                display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10,
                padding: '8px 12px',
                background: alreadyActive ? `${color}10` : 'var(--bg-secondary)',
                border: `1px solid ${alreadyActive ? color : 'var(--border-subtle)'}`,
                borderRadius: 2,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: '0.83rem', color: alreadyActive ? color : 'var(--text-primary)' }}>
                  {t(effect.name)}
                </div>
                {effect.description && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.3 }}>
                    {t(effect.description)}
                  </div>
                )}
                {manualNote(effect.id) && <div style={{ fontSize: '0.82rem', color: 'var(--color-warning)', marginTop: 3 }}>{manualNote(effect.id)}</div>}
                {effect.id === 'poisoned' && (
                  <select className="input select" aria-label="Veneno usado" value={poisonId} onChange={e => setPoisonId(e.target.value)}>
                    {POISONS.map(item => <option key={item.id} value={item.id}>{getEntityName(item.name)} ({item.damage})</option>)}
                    <option value="">Outro, o Mestre aplica</option>
                  </select>
                )}
                {effect.removalCondition && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 3 }}>
                    Remoção: {t(effect.removalCondition)}
                  </div>
                )}
              </div>
              {onApplyEffect && (
                <button
                  className={`btn btn-sm ${alreadyActive ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => alreadyActive ? null : handleApply(effect)}
                  disabled={alreadyActive}
                  style={{ flexShrink: 0, fontSize: '0.82rem' }}
                >
                  {alreadyActive ? 'Ativo' : <><Plus size={10} /> Aplicar</>}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
