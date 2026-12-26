import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { findLauncher, getLoaded, listProjectiles } from '../../rules/projectiles.ts'
import { ITEMS_BY_ID } from './ItemsTab.tsx'
import { tableIdOf, type TableEntity } from './session.ts'
import type { AttackResult } from './useTable.ts'
import styles from './Sheet.module.css'

interface Props {
  entity: TableEntity | null
  targets: TableEntity[]
  targetId: string
  result: AttackResult | null
  onClearResult: () => void
  onAction: (action: PlayerActionInput) => void
  onAttack: (targetId: string, attackType: AttackType) => void
  onOpenSkills: () => void
}

type AttackType = 'melee' | 'ranged' | 'magic'

const ATTACKS: [AttackType, string][] = [['melee', 'Corpo a corpo'], ['ranged', 'À distância'], ['magic', 'Energia']]

export default function AttackPanel({ entity, targets, targetId: aimedId, result, onClearResult, onAction, onAttack, onOpenSkills }: Props) {
  const [chosenId, setChosenId] = useState('')
  const [attackType, setAttackType] = useState<AttackType>('melee')
  if (!entity) return <p className="text-muted">Você pode atacar quando o Mestre colocar seu herói na mesa.</p>

  const targetId = chosenId || aimedId
  const launcher = attackType === 'ranged' ? findLauncher(entity, ITEMS_BY_ID) : null
  const needsProjectile = launcher !== null && !getLoaded(entity)
  const projectile = needsProjectile ? listProjectiles(entity, ITEMS_BY_ID)[0] : undefined
  const isEmpty = needsProjectile && !projectile

  const attack = () => {
    onClearResult()
    if (projectile) onAction({ kind: 'projectile', itemId: projectile.id })
    onAttack(targetId, attackType)
  }

  return (
    <div className={styles.stack}>
      <label className="form-group" style={{ margin: 0 }}>
        <span className="input-label">Alvo</span>
        <select className="input select" value={targetId} onChange={event => { setChosenId(event.target.value); onClearResult() }}>
          <option value="">{targets.length ? 'Escolha um alvo' : 'Ninguém à vista'}</option>
          {targets.map(target => <option key={tableIdOf(target)} value={tableIdOf(target)}>{target.name}</option>)}
        </select>
      </label>

      <div className="segmented">
        {ATTACKS.map(([type, label]) => (
          <button key={type} type="button" className={attackType === type ? 'is-on' : ''} aria-pressed={attackType === type} onClick={() => { setAttackType(type); onClearResult() }}>{label}</button>
        ))}
      </div>

      {isEmpty && <p>{getEntityName(launcher.item.name)} precisa de um projétil, e a mochila não tem nenhum.</p>}
      <button type="button" className="btn btn-primary" onClick={attack} disabled={!targetId || isEmpty}>Atacar</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSkills}><Glyph name="magia" size={18} /> Habilidades</button>

      {result && (
        <section className={styles.block} role="status">
          <strong className={styles.result} data-hit={result.hit}>{result.hit ? `Acertou e causou ${result.damage} de dano` : 'Errou'}</strong>
          <span className="text-muted">{result.typeLabel}: {result.attackTotal} contra defesa {result.defense}</span>
          {result.hit && <span className="text-muted">Dano: {result.damageFormula} + {result.damageBonus}, menos a defesa</span>}
        </section>
      )}
    </div>
  )
}
