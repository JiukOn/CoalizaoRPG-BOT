import { getEntityName } from '@shared/utils/entityFormatting.js'
import { EntityMark } from './EntityMark.tsx'
import { Glyph } from './Glyph.tsx'

type Id = string | number

interface Turn {
  id?: Id
  name?: string | object
}

interface Props {
  order?: Turn[]
  currentIndex?: number
  round?: number
  entities?: { id?: Id, tableId?: Id }[]
  meId?: Id | null
  onNext?: () => void
  onOpen?: () => void
}

const SHOWN_TURNS = 8

export default function TurnStrip({ order = [], currentIndex = 0, round = 1, entities = [], meId = null, onNext, onOpen }: Props) {
  const start = Math.min(Math.max(0, currentIndex), order.length - 1)
  const [current, ...upcoming] = [...order.slice(start), ...order.slice(0, start)].slice(0, SHOWN_TURNS)
  if (!current) return null
  const find = ({ id }: Turn) => entities.find(being => String(being.tableId ?? being.id) === String(id))
  const isMe = meId != null && String(current.id) === String(meId)

  return (
    <div className="turn-strip" role="group" aria-label={`Rodada ${round}`}>
      <button type="button" className="turn-current" onClick={onOpen} disabled={!onOpen}>
        <EntityMark entity={find(current)} name={current.name} size={42} />
        <span>
          <small>Rodada {round}</small>
          <strong>{isMe ? 'Sua vez' : getEntityName(current.name)}</strong>
        </span>
      </button>
      <ol>
        {upcoming.map((turn, index) => <li key={`${turn.id}-${index}`} title={getEntityName(turn.name)}><EntityMark entity={find(turn)} name={turn.name} size={32} /></li>)}
      </ol>
      {onNext && <button type="button" className="btn btn-primary btn-sm" onClick={onNext}>Próximo <Glyph name="direita" size={14} /></button>}
    </div>
  )
}
