import { useState } from 'react'
import { Swords, Crosshair, Zap, ChevronRight, Check, X, AlertTriangle, RefreshCw } from 'lucide-react'
import { getWeaponDamage, parseDamageFormula, resolveAttack, resolveDodge } from '../../utils/combatUtils.js'
import { getFinalAttribute } from '@shared/utils/attributeRules.js'
import { isUnconscious } from '@shared/utils/nearDeath.js'
import { classifyD20 } from '../../utils/diceRoller.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { useServer } from '../../context/ServerContext.jsx'
import { logCombat } from '../../services/telemetry.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

// ── Sub-components ────────────────────────────────────────────────────────────

function RollRow({ label, roll, bonus, attrLabel, total, classification }) {
  const typeColors = {
    critical: 'var(--color-success)',
    good:     '#86efac',
    neutral:  'var(--color-warning)',
    bad:      '#fca5a5',
    disaster: 'var(--color-danger)',
  }
  const color = typeColors[classification?.type] || 'var(--text-secondary)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.77rem', padding: '2px 0' }}>
      <span style={{ color: 'var(--text-muted)', minWidth: 72, flexShrink: 0 }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-mono)', color }}>
        🎲{roll}
      </span>
      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
        {bonus >= 0 ? '+' : ''}{bonus} {attrLabel}
      </span>
      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color, marginLeft: 2 }}>
        = {total}
      </span>
      {classification && (
        <span style={{ fontSize: '0.68rem', color, opacity: 0.8, marginLeft: 2 }}>
          ({classification.label})
        </span>
      )}
    </div>
  )
}

// ── Attack types ──────────────────────────────────────────────────────────────

const ATTACK_TYPES = [
  {
    id: 'melee',
    label: 'Corpo',
    fullLabel: 'Corpo a Corpo',
    icon: Swords,
    desc: 'FRC vs Defesa (FRC)',
    color: '#F87171',
  },
  {
    id: 'ranged',
    label: 'Dist.',
    fullLabel: 'Distância',
    icon: Crosshair,
    desc: 'PRE vs Defesa (FRC)',
    color: '#60A5FA',
  },
  {
    id: 'magic',
    label: 'Energia',
    fullLabel: 'Energético',
    icon: Zap,
    desc: 'ENR vs Defesa (RES)',
    color: '#C084FC',
  },
]

// ── Main component ────────────────────────────────────────────────────────────

export default function CombatResolver({ entities = [], onLogEntry, onApplyDamage }) {
  const { sessionCode } = useServer()
  const [attackerId,    setAttackerId]    = useState('')
  const [defenderId,    setDefenderId]    = useState('')
  const [attackType,    setAttackType]    = useState('melee')
  const [result,        setResult]        = useState(null)
  const [rolling,       setRolling]       = useState(false)
  const [damageApplied, setDamageApplied] = useState(false)
  const [damageFormula, setDamageFormula] = useState('')
  const [defenseBonus,  setDefenseBonus]  = useState(0)

  const attacker = entities.find(e => String(e.tableId) === String(attackerId))
  const defender = entities.find(e => String(e.tableId) === String(defenderId))
  const canResolve = attackerId && defenderId && attackerId !== defenderId && !rolling && !isUnconscious(attacker)
    && (!damageFormula.trim() || parseDamageFormula(damageFormula) !== null)

  const reset = () => {
    setResult(null)
    setDamageApplied(false)
  }

  // ── Resolve combat ────────────────────────────────────────────────────────

  const handleResolve = () => {
    if (!canResolve) return
    setRolling(true)
    setResult(null)
    setDamageApplied(false)

    // Brief delay for "rolling" feel
    setTimeout(() => {
      const res = resolveAttack({ attacker, defender, attackType, damageFormula, defenseBonus })
      res.attackClassification = classifyD20(res.attackRoll)

      // Build log entry
      const an = attacker?.name ?? 'Atacante'
      const dn = defender?.name ?? 'Defensor'
      if (res.hit) {
        onLogEntry?.(
          `✅ ${an} → ${dn} [${res.typeLabel}]: ${res.attackTotal} vs Defesa ${res.defense}, ` +
          `🗡️ ${res.damage} de dano`
        )
        sfx.init()
        sfx.play('combat_hit')
      } else {
        onLogEntry?.(`❌ ${an} errou ${dn} [${res.typeLabel}]: ${res.attackTotal} vs Defesa ${res.defense}`)
        sfx.init()
        sfx.play('combat_miss')
      }

      logCombat(sessionCode, {
        attacker: getI18nText(an),
        target: getI18nText(dn),
        attackType,
        attackRoll: res.attackRoll,
        hit: res.hit,
        damage: res.damage,
        details: `${res.typeLabel}: ${res.attackTotal} vs Defesa ${res.defense}`,
      })

      setResult(res)
      setRolling(false)
    }, 380)
  }

  // ── Apply damage ──────────────────────────────────────────────────────────

  const handleApplyDamage = () => {
    if (!result?.hit || !defenderId || damageApplied) return
    onApplyDamage?.(defenderId, result.damage)
    setDamageApplied(true)
    const dn = defender?.name ?? 'Defensor'
    onLogEntry?.(`🩸 ${dn}: −${result.damage} HP`)
  }

  // ── Dodge test ────────────────────────────────────────────────────────────

  const handleDodgeTest = () => {
    if (!result?.hit || !defender) return
    const { dodgeRoll, dodgeTotal, dodged } = resolveDodge(getFinalAttribute(defender, 'dex'), result.attackTotal)
    const dn = defender?.name ?? 'Defensor'
    onLogEntry?.(dodged
      ? `🛡️ ${dn} esquivou! DEX: 🎲${dodgeRoll} = ${dodgeTotal} > ${result.attackTotal}`
      : `💥 ${dn} não esquivou. DEX: 🎲${dodgeRoll} = ${dodgeTotal} ≤ ${result.attackTotal}`)
    setResult({ ...result, dodgeTested: true, hit: !dodged })
  }

  // ── UI ────────────────────────────────────────────────────────────────────

  const hitColor = result?.hit
    ? 'var(--color-success)'
    : 'var(--color-danger)'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', overflow: 'hidden' }}>

      {/* Attacker / Defender selectors */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 5, alignItems: 'center' }}>
        <select
          className="input select"
          value={attackerId}
          onChange={e => { setAttackerId(e.target.value); reset() }}
          style={{ fontSize: '0.73rem', padding: '3px 5px' }}
        >
          <option value="">— Atacante —</option>
          {entities.map(e => (
            <option key={e.tableId} value={e.tableId}>{e.name}</option>
          ))}
        </select>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem', textAlign: 'center', fontWeight: 700 }}>VS</span>
        <select
          className="input select"
          value={defenderId}
          onChange={e => { setDefenderId(e.target.value); reset() }}
          style={{ fontSize: '0.73rem', padding: '3px 5px' }}
        >
          <option value="">— Defensor —</option>
          {entities.map(e => (
            <option key={e.tableId} value={e.tableId}>{e.name}</option>
          ))}
        </select>
      </div>

      {/* Attack type selector */}
      <div style={{ display: 'flex', gap: 4 }}>
        {ATTACK_TYPES.map(t => {
          const Icon = t.icon
          const active = attackType === t.id
          return (
            <button
              key={t.id}
              title={`${t.fullLabel}: ${t.desc}`}
              onClick={() => { setAttackType(t.id); reset() }}
              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
              style={{
                flex: 1,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
                padding: '4px 3px', fontSize: '0.65rem',
                borderColor: active ? undefined : t.color,
                color: active ? undefined : t.color,
              }}
            >
              <Icon size={11} />
              {t.label}
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <label style={{ flex: 1, fontSize: '0.65rem', color: 'var(--text-muted)' }}>
          Dado de dano
          <input
            className="input"
            value={damageFormula}
            onChange={e => { setDamageFormula(e.target.value); reset() }}
            placeholder={getWeaponDamage(attacker) || '1d4'}
            style={{ width: '100%', fontSize: '0.73rem', padding: '3px 5px' }}
          />
        </label>
        <label style={{ flex: 1, fontSize: '0.65rem', color: 'var(--text-muted)' }}>
          Bônus extra de Defesa
          <input
            className="input"
            type="number"
            value={defenseBonus}
            onChange={e => { setDefenseBonus(Number(e.target.value) || 0); reset() }}
            style={{ width: '100%', fontSize: '0.73rem', padding: '3px 5px' }}
          />
        </label>
      </div>

      {/* Resolve button */}
      <button
        className="btn btn-primary"
        onClick={handleResolve}
        disabled={!canResolve}
        style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
      >
        {rolling
          ? <><RefreshCw size={13} style={{ animation: 'spin 0.7s linear infinite' }} /> Rolando…</>
          : <><ChevronRight size={13} /> Resolver Combate</>
        }
      </button>

      {/* Result panel */}
      {result && (
        <div style={{
          flex: 1, overflowY: 'auto',
          background: 'var(--bg-tertiary)',
          border: `1px solid ${hitColor}`,
          borderRadius: 6, padding: '8px 10px',
          display: 'flex', flexDirection: 'column', gap: 6,
        }}>

          {/* Type badge */}
          <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            {result.typeLabel}
          </div>

          <RollRow
            label={`${attacker?.name ?? 'Ataque'}:`}
            roll={result.attackRoll}
            bonus={result.attackBonus}
            attrLabel={result.attackAttr.toUpperCase()}
            total={result.attackTotal}
            classification={result.attackClassification}
          />
          <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)' }}>
            Defesa de {defender?.name ?? 'Defensor'}: <strong>{result.defense}</strong>
          </div>

          {/* Hit / Miss verdict */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '5px 8px', borderRadius: 4,
            background: result.hit ? 'rgba(74,222,128,0.1)' : 'rgba(248,113,113,0.1)',
            border: `1px solid ${hitColor}`,
          }}>
            {result.hit
              ? <Check size={13} color="var(--color-success)" />
              : <X     size={13} color="var(--color-danger)" />
            }
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: hitColor, flex: 1 }}>
              {result.hit ? 'ACERTO!' : result.dodgeTested ? 'ESQUIVOU!' : 'ERROU!'}
            </span>
            {result.hit && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: '#F87171', fontWeight: 700 }}>
                🗡️ {result.damage} ({result.damageFormula}: {result.damageRoll} + {result.damageBonus} − {result.defense})
              </span>
            )}
          </div>

          {/* Action buttons (only when hit) */}
          {result.hit && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {!damageApplied ? (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={handleApplyDamage}
                  style={{ fontSize: '0.73rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                >
                  🩸 Aplicar {result.damage} dano em {defender?.name ?? 'Defensor'}
                </button>
              ) : (
                <div style={{ fontSize: '0.73rem', color: 'var(--color-success)', textAlign: 'center', padding: '2px 0' }}>
                  ✅ Dano aplicado em {defender?.name}.
                </div>
              )}

              <button
                className="btn btn-sm btn-ghost"
                onClick={handleDodgeTest}
                disabled={damageApplied}
                title="Rolar esquiva para o defensor (1d20+DEX vs total do ataque)"
                style={{ fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                🛡️ Testar Esquiva ({defender?.name ?? 'Defensor'})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!result && !rolling && (
        <div style={{
          flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'var(--text-muted)', fontSize: '0.75rem', textAlign: 'center',
          padding: '0 8px',
        }}>
          {entities.length === 0
            ? 'Adicione entidades à mesa para resolver combate.'
            : 'Selecione atacante e defensor, depois clique em Resolver.'}
        </div>
      )}
    </div>
  )
}
