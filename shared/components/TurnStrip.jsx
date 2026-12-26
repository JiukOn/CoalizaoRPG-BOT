import { Glyph } from '../icons/index.jsx'
import Portrait from './Portrait.jsx'
import { getEntityName } from '../utils/entityFormatting.js'
import { getEntityKind } from '../../src/rules/entity.ts'

/** @param {any} props */
export function EntityMark({ entity, name, size = 36 }) {
  const kind = getEntityKind(entity) || 'npc'
  return (
    <span className={`mark mark-${kind}`} style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <span>
        <Portrait src={entity?.avatar || entity?.tokenImage} name={entity?.name || name || '?'} />
      </span>
    </span>
  )
}

/** @param {any} props */
export default function TurnStrip({ order = [], currentIndex = 0, round = 1, entities = [], meId = null, onNext, onOpen }) {
  if (order.length === 0) return null
  const start = Math.min(Math.max(0, currentIndex), order.length - 1)
  const upcoming = order.map((_, i) => order[(start + i) % order.length]).slice(0, 8)
  const find = (entry) => entities.find(e => String(e.tableId ?? e.id) === String(entry.id)) || null
  const current = upcoming[0]
  const isMe = meId != null && String(current.id) === String(meId)

  return (
    <div className="turn-strip" role="group" aria-label={`Rodada ${round}`}>
      <button className="turn-current" onClick={onOpen} disabled={!onOpen}>
        <EntityMark entity={find(current)} name={current.name} size={42} />
        <span>
          <small>Rodada {round}</small>
          <strong>{isMe ? 'Sua vez' : getEntityName(current.name)}</strong>
        </span>
      </button>
      <ol>
        {upcoming.slice(1).map((entry, i) => (
          <li key={`${entry.id}-${i}`} title={getEntityName(entry.name)}>
            <EntityMark entity={find(entry)} name={entry.name} size={32} />
          </li>
        ))}
      </ol>
      {onNext && (
        <button className="btn btn-primary btn-sm" onClick={onNext}>
          Próximo <Glyph name="direita" size={14} />
        </button>
      )}
    </div>
  )
}
