/* DiceRollerWidget.jsx — Interactive, Full-Featured Dice Roller for Coalizão RPG */
import { useState, useCallback } from 'react'
import { rollDie, classifyD20, classifyD4 } from '@rules/dice.ts'
import { sfx } from '@shared/utils/sfxPlayer.js'
import { useServer } from '../../context/ServerContext.jsx'
import { recordDice } from '@client/master/metrics/tableLog.ts'
import { Dices, Sparkles, RotateCcw } from '@shared/icons/index.jsx'

const ATTR_SHORTCUTS = [
  { label: 'FRC', value: 0 },
  { label: 'DEX', value: 0 },
  { label: 'VIT', value: 0 },
  { label: 'INT', value: 0 },
  { label: 'CRM', value: 0 },
  { label: 'RES', value: 0 },
  { label: 'PRE', value: 0 },
  { label: 'ENR', value: 0 },
]

export default function DiceRollerWidget({ onLogEntry }) {
  const { sessionCode } = useServer()
  const [diceType, setDiceType] = useState('d20')
  const [diceCount, setDiceCount] = useState(1)
  const [modifier, setModifier] = useState(0)
  const [results, setResults] = useState([])
  const [advantage, setAdvantage] = useState('none') // 'none' | 'advantage' | 'disadvantage'

  const roll = useCallback((customMod = null) => {
    sfx.init()
    sfx.play('dice_roll')
    
    const activeMod = customMod !== null ? customMod : modifier
    const faces = diceType === 'd20' ? 20 : 4
    const classifyFn = diceType === 'd20' ? classifyD20 : classifyD4

    let rolls = []
    
    // Advantage only applies if count is 1 and it's a d20
    if (diceCount === 1 && advantage !== 'none' && diceType === 'd20') {
      const r1 = rollDie(faces)
      const r2 = rollDie(faces)
      const chosen = advantage === 'advantage' ? Math.max(r1, r2) : Math.min(r1, r2)
      rolls = [
        { value: r1, used: r1 === chosen, ...classifyFn(r1) },
        { value: r2, used: r2 === chosen, ...classifyFn(r2) },
      ]
      const chosenResult = classifyFn(chosen)
      const total = chosen + activeMod
      const entry = `${diceType.toUpperCase()} (${advantage === 'advantage' ? 'Vantagem' : 'Desvantagem'}): [${r1}, ${r2}] → ${chosen}${activeMod ? ` + ${activeMod} = ${total}` : ''} — ${chosenResult.label}`
      onLogEntry?.(entry)
    } else {
      let rolledValues = []
      let totalSum = 0
      for (let i = 0; i < diceCount; i++) {
        const r = rollDie(faces)
        rolledValues.push(r)
        totalSum += r
        rolls.push({ value: r, used: true, ...classifyFn(r) })
      }
      const total = totalSum + activeMod
      const valuesStr = rolledValues.join(', ')
      const classesParsed = rolls.map(r => r.label)
      const entry = `${diceCount}${diceType.toUpperCase()}: [${valuesStr}]${activeMod ? ` + ${activeMod} = ${total}` : (diceCount > 1 ? ` = ${total}` : '')} — ${classesParsed.join(', ')}`
      onLogEntry?.(entry)
    }

    recordDice(sessionCode, {
      author: 'Mestre',
      diceType,
      raw: rolls.filter(r => r.used).slice(0, advantage !== 'none' && diceCount === 1 ? 1 : undefined).map(r => r.value),
      modifier: activeMod,
    })
    setResults(prev => [...rolls.map((r, i) => ({ ...r, id: Date.now() + i + Math.random(), modifier: activeMod })), ...prev].slice(0, 30))
  }, [diceType, diceCount, modifier, advantage, onLogEntry, sessionCode])

  const getCardClass = (classification) => {
    const cl = classification?.toLowerCase().replace(/[!]/g, '') || ''
    if (cl.includes('crítico') || cl.includes('melhor')) return 'critical'
    if (cl.includes('bom')) return 'good'
    if (cl.includes('normal')) return 'normal'
    if (cl.includes('ruim') || cl.includes('pior')) return 'bad'
    if (cl.includes('desastre')) return 'disaster'
    return ''
  }

  const clearHistory = () => setResults([])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', gap: 12 }}>
      <div className="segmented">
        <button className={diceType === 'd20' ? 'is-on' : ''} aria-pressed={diceType === 'd20'} onClick={() => setDiceType('d20')}>D20, testes</button>
        <button className={diceType === 'd4' ? 'is-on' : ''} aria-pressed={diceType === 'd4'} onClick={() => setDiceType('d4')}>D4, dano e efeitos</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="dice-field">
          Quantidade
          <input
            type="number"
            min="1"
            max="20"
            value={diceCount}
            onChange={e => setDiceCount(Math.max(1, Math.min(20, parseInt(e.target.value) || 1)))}
            className="input"
          />
        </label>
        <label className="dice-field">
          Bônus
          <input
            type="number"
            value={modifier}
            onChange={e => setModifier(parseInt(e.target.value) || 0)}
            className="input"
          />
        </label>
      </div>
      {diceType === 'd20' && diceCount === 1 && (
        <div className="segmented">
          {[['disadvantage', 'Desvantagem'], ['none', 'Normal'], ['advantage', 'Vantagem']].map(([id, label]) => (
            <button key={id} className={advantage === id ? 'is-on' : ''} aria-pressed={advantage === id} onClick={() => setAdvantage(id)}>{label}</button>
          ))}
        </div>
      )}
      <button className="btn btn-primary" onClick={() => roll()}>
        <Dices size={20} /> Rolar
      </button>

      {/* Results History */}
      <div style={{ flex: 1, minHeight: 120, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border-subtle)' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
            Últimas rolagens
          </span>
          {results.length > 0 && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={clearHistory}
              style={{ fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 4 }}
            >
              <RotateCcw size={16} /> Limpar
            </button>
          )}
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start', gap: 8 }}>
          {results.length === 0 ? (
            <div style={{ flex: 1, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', padding: '12px 0' }}>
              Nenhuma rolagem ainda.
            </div>
          ) : (
            results.map(r => (
              <div
                key={r.id}
                className={`dice-result-card ${getCardClass(r.label)} ${!r.used ? 'not-used' : ''}`}
                style={{
                  minWidth: 80,
                  padding: '8px 12px',
                  borderRadius: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-subtle)',
                  ...(!r.used ? { opacity: 0.4, filter: 'grayscale(0.6)' } : {}),
                }}
              >
                <span className="dice-result-value" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                  {r.value}{r.modifier ? <span style={{ fontSize: '0.7em', opacity: 0.75 }}>+{r.modifier}</span> : ''}
                </span>
                <span className="dice-result-label" style={{ fontSize: '0.82rem', fontWeight: 700, marginTop: 2 }}>
                  {r.label}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
