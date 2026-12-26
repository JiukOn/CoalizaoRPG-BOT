import { useState } from 'react'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { canAct as canEntityAct, getBlock } from '../../rules/effects.ts'
import { getNearDeath } from '../../rules/nearDeath.ts'
import { playSound } from '../sound.ts'
import MoreActions from './MoreActions.tsx'
import type { TableEntity } from './session.ts'

export type RollMode = 'normal' | 'advantage' | 'disadvantage'
export type TestInput = Extract<PlayerActionInput, { kind: 'attribute' | 'investigate' | 'stealth' | 'attack' }>

export interface Aim {
  id: string | number
  name?: string
  distance: number | null
  cover: { coverType: string, label: string } | null
}

interface Props {
  entity: TableEntity
  aim: Aim | null
  canAct: boolean
  onAction: (action: PlayerActionInput) => void
  onOpenSkills: () => void
  onOpenCombat: () => void
  onOpenHotbar: () => void
}

type Tray = 'vida' | 'mais'

const VITALS = [
  { field: 'hp', max: 'maxHp', label: 'Vida', color: 'var(--enemy)' },
  { field: 'enr', max: 'maxEnr', label: 'Energia', color: 'var(--hero)' },
] as const
const TITLES: Record<Tray, string> = { vida: 'Vida e energia', mais: 'Mais ações' }

function readVitals(entity: TableEntity) {
  return VITALS.map(({ field, max, ...vital }) => {
    const [value, limit] = [entity[field] ?? 0, entity[max] ?? 0]
    return { ...vital, field, value, limit, percent: limit > 0 ? Math.max(0, Math.min(100, value / limit * 100)) : 0 }
  })
}

function Stopped({ title, text }: { title: string, text: string }) {
  return (
    <div className="actions" role="status">
      <div className="plate near-death">
        <Glyph name="caveira" size={34} />
        <span><strong>{title}</strong>{text}</span>
      </div>
    </div>
  )
}

export default function ActionBar({ entity, aim, canAct, onAction, onOpenSkills, onOpenCombat, onOpenHotbar }: Props) {
  const [isShown, setIsShown] = useState<boolean | null>(null)
  const [tray, setTray] = useState<Tray | null>(null)
  const [mode, setMode] = useState<RollMode>('normal')
  const [tendency, setTendency] = useState<string | null>(null)

  const nearDeath = getNearDeath(entity)
  if (nearDeath) return <Stopped title={`Quase Morte, turno ${nearDeath.turns} de ${nearDeath.limit}`} text="Você está inconsciente e não pode agir." />
  if (!canEntityAct(entity)) return <Stopped title={getBlock(entity)?.reason ?? 'Seu turno está bloqueado'} text="Você não pode agir agora." />

  const isExpanded = isShown ?? canAct
  const vitals = readVitals(entity)
  const toggleTray = (next: Tray) => setTray(current => (current === next ? null : next))
  const leaveTo = (open: () => void) => () => {
    setTray(null)
    open()
  }

  const roll = (action: PlayerActionInput) => {
    playSound('dice_roll')
    onAction(action)
  }

  const test = (action: TestInput) => {
    roll({ ...action, mode, tendency })
    setTendency(null)
  }

  const changeVital = (field: 'hp' | 'enr', delta: number) => {
    playSound(delta > 0 ? 'turn_alert' : 'combat_hit')
    onAction({ kind: 'vitals', field, delta })
  }

  return (
    <>
      <button type="button" className="plate vitals" onClick={() => toggleTray('vida')} aria-expanded={tray === 'vida'} aria-label="Vida e energia">
        <EntityMark entity={{ ...entity, entityType: 'hero' }} size={46} />
        <span>
          <strong>{entity.name}</strong>
          {vitals.map(({ field, label, value, limit, percent, color }) => (
            <span key={field} className="vital-row">
              <span className="vital-track"><i style={{ width: `${percent}%`, background: color }} /></span>
              {value}/{limit} {label.toLowerCase()}
            </span>
          ))}
        </span>
      </button>

      <div className="actions">
        {tray && (
          <div className="plate action-tray">
            <div className="tray-head">
              <h2>{TITLES[tray]}</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setTray(null)} aria-label="Fechar"><Glyph name="fechar" size={16} /></button>
            </div>
            {tray === 'vida' && vitals.map(({ field, label, value, limit }) => (
              <div key={field} className="rail-row">
                <span>{label}: <strong style={{ color: 'var(--text-primary)' }}>{value} de {limit}</strong></span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-secondary btn-icon" onClick={() => changeVital(field, -1)} aria-label={`Tirar 1 de ${label}`}><Glyph name="min" size={16} /></button>
                  <button type="button" className="btn btn-secondary btn-icon" onClick={() => changeVital(field, 1)} aria-label={`Somar 1 em ${label}`}><Glyph name="mais" size={16} /></button>
                </span>
              </div>
            ))}
            {tray === 'mais' && (
              <MoreActions
                entity={entity}
                mode={mode}
                tendency={tendency}
                onMode={setMode}
                onTendency={setTendency}
                onTest={test}
                onRoll={roll}
                onAction={onAction}
                onClose={() => setTray(null)}
                onOpenCombat={leaveTo(onOpenCombat)}
                onOpenHotbar={leaveTo(onOpenHotbar)}
              />
            )}
          </div>
        )}

        {isExpanded && aim && (
          <div className="plate target-plate">
            <Glyph name="alvo" size={16} color="var(--enemy)" />
            <strong>{aim.name}</strong>
            {aim.distance !== null && <span>{aim.distance.toFixed(1).replace('.', ',')} m</span>}
            {aim.cover && aim.cover.coverType !== 'none' && <span>{aim.cover.label}</span>}
          </div>
        )}

        {isExpanded && (
          <div className="actions-main">
            <button type="button" className="action" onClick={() => test({ kind: 'attack', attackType: 'melee', targetId: aim?.id })}><Glyph name="corpo" size={24} /> Corpo a corpo</button>
            <button type="button" className="action" onClick={() => test({ kind: 'attack', attackType: 'ranged', targetId: aim?.id })}><Glyph name="distancia" size={24} /> À distância</button>
            <button type="button" className="die-button" onClick={() => roll({ kind: 'roll', sides: 20, mode })} aria-label="Rolar 1d20"><Glyph name="d20" size={34} />Rolar</button>
            <button type="button" className="action" onClick={leaveTo(onOpenSkills)}><Glyph name="magia" size={24} /> Habilidades</button>
            <button type="button" className={`action ${tray === 'mais' ? 'is-on' : ''}`} aria-expanded={tray === 'mais'} onClick={() => toggleTray('mais')}><Glyph name="mais" size={24} /> Mais</button>
          </div>
        )}
        <button type="button" className="plate actions-toggle" aria-expanded={isExpanded} onClick={() => { setIsShown(!isExpanded); setTray(null) }}>
          <Glyph name={isExpanded ? 'abaixo' : 'acima'} size={14} /> {isExpanded ? 'Esconder ações' : 'Minhas ações'}
        </button>
      </div>
    </>
  )
}
