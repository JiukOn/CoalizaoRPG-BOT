/* CombatAssistant.jsx — Facilitates attack rolls between entities */
import { useState } from 'react'
import { Swords, Target, Crosshair, Sparkles } from 'lucide-react'
import { resolveAttack, resolveDodge } from '../../utils/combatUtils.js'
import { getFinalAttribute } from '@shared/utils/attributeRules.js'

export default function CombatAssistant({ entities = [], onLogEntry }) {
  const [attackerId, setAttackerId] = useState('')
  const [defenderId, setDefenderId] = useState('')
  const [attackType, setAttackType] = useState('melee')
  const [isEvasion, setIsEvasion] = useState(false)
  const [lastResult, setLastResult] = useState(null)

  const handleResolve = () => {
    if (!attackerId || !defenderId) {
      onLogEntry?.('⚠️ Selecione um atacante e um alvo no Assistente de Combate.')
      return
    }

    const atk = entities.find(e => e.tableId === attackerId)
    const def = entities.find(e => e.tableId === defenderId)
    if (!atk || !def) return

    const result = resolveAttack({ attacker: atk, defender: def, attackType })
    const dodge = isEvasion && result.hit ? resolveDodge(getFinalAttribute(def, 'dex'), result.attackTotal) : null
    const hit = result.hit && !dodge?.dodged
    const outcome = hit ? '💥 ACERTOU' : dodge ? '🛡️ ESQUIVOU' : '🛡️ DEFENDEU'
    onLogEntry?.(`⚔️ ${atk.name} ➔ ${def.name} [${result.typeLabel}]: Atk ${result.attackTotal} vs Defesa ${result.defense}. ${outcome}`)

    setLastResult({ ...result, hit, attacker: atk, defender: def })
  }

  const handleRollDamage = () => {
    if (!lastResult?.hit) return
    onLogEntry?.(`🩸 ${lastResult.attacker.name} causou [ ${lastResult.damage} ] de dano em ${lastResult.defender.name} (${lastResult.damageFormula}: ${lastResult.damageRoll} + ${lastResult.damageBonus} - Defesa ${lastResult.defense})`)

    // Clear last result after rolling damage so they don't click endlessly
    setLastResult(null)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '0 8px', height: '100%' }}>
      
      <div style={{ display: 'flex', gap: '8px' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>ATACANTE</label>
          <select className="input" style={{ width: '100%', fontSize: '0.8rem', padding: '4px' }} value={attackerId} onChange={e => setAttackerId(e.target.value)}>
            <option value="">Selecione...</option>
            {entities.map(e => <option key={e.tableId} value={e.tableId}>{e.name}</option>)}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>ALVO</label>
          <select className="input" style={{ width: '100%', fontSize: '0.8rem', padding: '4px' }} value={defenderId} onChange={e => setDefenderId(e.target.value)}>
            <option value="">Selecione...</option>
            {entities.map(e => <option key={e.tableId} value={e.tableId}>{e.name}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>TIPO DE ATAQUE</label>
          <select className="input" style={{ width: '100%', fontSize: '0.8rem', padding: '4px' }} value={attackType} onChange={e => setAttackType(e.target.value)}>
            <option value="melee">Corpo a Corpo</option>
            <option value="ranged">À Distância</option>
            <option value="magic">Energético</option>
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', marginTop: '14px', gap: '4px' }}>
          <input 
            type="checkbox" 
            id="evasion" 
            checked={isEvasion} 
            onChange={e => setIsEvasion(e.target.checked)} 
          />
          <label htmlFor="evasion" style={{ fontSize: '0.75rem', cursor: 'pointer', }}>Esquiva?</label>
        </div>
      </div>

      <button className="btn btn-primary" style={{ marginTop: '4px', width: '100%' }} onClick={handleResolve}>
        <Crosshair size={14} /> Resolver Ataque
      </button>

      {lastResult?.hit && (
        <div style={{ marginTop: '8px', padding: '8px', background: 'var(--bg-tertiary)', borderRadius: '6px', border: '1px solid var(--color-success)', textAlign: 'center' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-success)', marginBottom: '6px' }}>💥 ATAQUE ACERTOU!</div>
          <button className="btn btn-secondary" style={{ width: '100%', borderColor: 'var(--color-danger)', color: 'var(--color-danger)' }} onClick={handleRollDamage}>
            🩸 Rolar Dano
          </button>
        </div>
      )}

      {lastResult && !lastResult.hit && (
        <div style={{ marginTop: '8px', padding: '8px', background: 'var(--bg-tertiary)', borderRadius: '6px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>🛡️ ATAQUE FALHOU</div>
        </div>
      )}

    </div>
  )
}
