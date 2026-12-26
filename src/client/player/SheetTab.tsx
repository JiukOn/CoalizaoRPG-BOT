import { Glyph } from '@shared/icons/index.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { getClassName } from '@shared/utils/catalogNames.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { ATTRIBUTE_KEYS, getBonus, getFinalAttributes } from '../../rules/attributes.ts'
import { calculateLevelProgress } from '../../rules/level.ts'
import { playSound } from '../sound.ts'
import SpecialPoints from './SpecialPoints.tsx'
import type { TableEntity } from './session.ts'
import styles from './Sheet.module.css'

interface Props {
  entity: TableEntity | null
  onAction: (action: PlayerActionInput) => void
  onLevelUp: () => void
  onRest: () => void
  onOpenSkills: () => void
}

const formatBonus = (bonus: number) => (bonus >= 0 ? `+${bonus}` : `${bonus}`)

export default function SheetTab({ entity, onAction, onLevelUp, onRest, onOpenSkills }: Props) {
  if (!entity) return <p className="text-muted">Sua ficha aparece quando o Mestre colocar seu herói na mesa.</p>

  const attributes = getFinalAttributes(entity)
  const { level, xp, nextLevelXp, progressPercent, canLevelUp } = calculateLevelProgress(entity.xp, entity.level || 1)
  const effects = entity.effects ?? []

  return (
    <div className={styles.stack}>
      <section className={`${styles.block} ${styles.identity}`}>
        <EntityMark entity={{ ...entity, entityType: 'hero' }} name={entity.name} size={54} />
        <div>
          <strong>{entity.name}</strong>
          <span className="text-muted">{getClassName(entity.class || entity.classId) || 'Sem classe'}, nível {level}</span>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRest}>Descansar</button>
      </section>

      <section className={styles.block}>
        <div className={styles.row}>
          <span>{nextLevelXp === null ? `${xp} XP, nível máximo` : `${xp} de ${nextLevelXp} XP para o próximo nível`}</span>
          {canLevelUp && <button type="button" className="btn btn-primary btn-sm" onClick={onLevelUp}>Subir de nível</button>}
        </div>
        <div className={styles.bar}><span style={{ width: `${progressPercent}%` }} /></div>
      </section>

      <section className={styles.block}>
        <h4>Atributos</h4>
        <div className={styles.attributes}>
          {ATTRIBUTE_KEYS.map(attribute => (
            <button
              key={attribute}
              type="button"
              title={`Rolar ${attribute.toUpperCase()}`}
              onClick={() => {
                playSound('dice_roll')
                onAction({ kind: 'attribute', attribute })
              }}
            >
              <small>{attribute.toUpperCase()}</small>
              <strong>{attributes[attribute]}</strong>
              <small>{formatBonus(getBonus(attributes[attribute]))}</small>
            </button>
          ))}
        </div>
      </section>

      {effects.length > 0 && (
        <section className={styles.block}>
          <h4>Efeitos ativos</h4>
          <ul className={styles.effects}>
            {effects.map(effect => (
              <li key={effect.id} className={styles.row}>
                <span>{getEntityName(effect.name) || effect.id}</span>
                {effect.turnsRemaining != null && <span className="text-muted">{effect.turnsRemaining} {effect.turnsRemaining === 1 ? 'turno' : 'turnos'}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <SpecialPoints entity={entity} onSpend={point => onAction({ kind: 'point', point })} />
      <button type="button" className="btn btn-secondary" onClick={onOpenSkills}><Glyph name="magia" size={18} /> Habilidades</button>
    </div>
  )
}
