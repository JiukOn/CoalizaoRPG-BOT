import { useState } from 'react'
import { BASE_EFFECTS } from '@data/effects/index.js'
import { BASE_ITEMS } from '@data/items/index.js'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { effectName, getEffects, MOMENT_TESTS, NARRATED, triggerMomentTest, WITHOUT_RULE, type ActiveEffect } from '../../../rules/effects.ts'
import type { Item } from '../../../rules/equipment.ts'
import type { TableBeing } from './being.ts'
import styles from './Table.module.css'

interface EffectRecord extends ActiveEffect {
  id: string
  description?: string | object
  removalCondition?: string | object
}

interface Props {
  being: TableBeing
  onChange: (effects: ActiveEffect[], message: string) => void
}

const CATEGORIES: [string, string][] = [
  ['condicoes', 'Condições'],
  ['doencas', 'Doenças'],
  ['maldicoes', 'Maldições'],
  ['psicologicosAtivos', 'Psicológicos ativos'],
  ['psicologicosPassivos', 'Psicológicos passivos'],
  ['efeitosUnicos', 'Efeitos únicos'],
]
const EFFECTS = BASE_EFFECTS as Record<string, EffectRecord[]>
const POISONS = (BASE_ITEMS as Item[]).filter(({ type, damage }) => type === 'Veneno' && damage)
const POISONED = 'poisoned'

function getManualNote(id: string): string {
  if (WITHOUT_RULE.includes(id)) return 'Sem regra definida nos arquivos: o Mestre aplica à mão.'
  return NARRATED.includes(id) ? 'O Mestre aplica na narração.' : ''
}

export default function Effects({ being, onChange }: Props) {
  const [category, setCategory] = useState('condicoes')
  const [turns, setTurns] = useState('')
  const [poisonId, setPoisonId] = useState(POISONS[0]?.id ?? '')
  const active = getEffects(being)
  const name = getEntityName(being.name)

  const apply = (effect: EffectRecord) => {
    const poison = effect.id === POISONED ? POISONS.find(({ id }) => id === poisonId) : undefined
    const applied: ActiveEffect = {
      ...effect,
      turnsRemaining: turns === '' ? null : Math.max(1, Math.trunc(Number(turns)) || 1),
      turnsActive: 0,
      ...(poison?.damage ? { damage: poison.damage } : {}),
    }
    onChange([...active, applied], `**${name}** recebeu **${effectName(applied)}**.`)
  }

  const remove = (effect: ActiveEffect) => onChange(active.filter(other => other !== effect), `**${name}** se livrou de **${effectName(effect)}**.`)

  const testMoment = (id: string) => {
    const result = triggerMomentTest(being, id)
    if (result) onChange(result.effects, `**${name}**: ${result.message}`)
  }

  return (
    <div className={styles.stack}>
      {active.length > 0 && (
        <ul className={styles.effects} aria-label="Efeitos ativos">
          {active.map((effect, index) => {
            const test = MOMENT_TESTS[effect.id ?? '']
            return (
              <li key={`${index}-${effect.id}`} data-active>
                <div><strong>{effectName(effect)}</strong>{effect.turnsRemaining != null && <small>Faltam {effect.turnsRemaining} {effect.turnsRemaining === 1 ? 'turno' : 'turnos'}</small>}</div>
                {test && <button type="button" className="btn btn-secondary btn-sm" onClick={() => testMoment(effect.id ?? '')}>{test.label}</button>}
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => remove(effect)} aria-label={`Remover ${effectName(effect)}`}><Glyph name="fechar" size={14} /></button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="segmented" role="group" aria-label="Tipo de efeito">
        {CATEGORIES.map(([id, label]) => <button key={id} type="button" className={category === id ? 'is-on' : ''} aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}
      </div>
      <label className={styles.turns}>
        <span className="input-label">Duração em turnos (vazio dura até sair)</span>
        <input className="input" type="number" min={1} max={99} value={turns} onChange={event => setTurns(event.target.value)} />
      </label>
      <ul className={styles.effects}>
        {(EFFECTS[category] ?? []).map(effect => {
          const isActive = active.some(({ id }) => id === effect.id)
          const note = getManualNote(effect.id)
          return (
            <li key={effect.id} data-active={isActive}>
              <div>
                <strong>{effectName(effect)}</strong>
                {effect.description && <small>{getEntityName(effect.description)}</small>}
                {note && <small className={styles.note}>{note}</small>}
                {effect.id === POISONED && (
                  <select className="input select" aria-label="Veneno usado" value={poisonId} onChange={event => setPoisonId(event.target.value)}>
                    {POISONS.map(({ id, name: poison, damage }) => <option key={id} value={id}>{getEntityName(poison)} ({damage})</option>)}
                    <option value="">Outro, o Mestre aplica</option>
                  </select>
                )}
                {effect.removalCondition && <small>Remoção: {getEntityName(effect.removalCondition)}</small>}
              </div>
              <button type="button" className={`btn btn-sm ${isActive ? 'btn-secondary' : 'btn-primary'}`} disabled={isActive} onClick={() => apply(effect)}>{isActive ? 'Ativo' : 'Aplicar'}</button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
