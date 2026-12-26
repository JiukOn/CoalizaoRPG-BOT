import { getEntityKind, type Entity } from '../../rules/entity.ts'
import Portrait from './Portrait.tsx'

interface Props {
  entity?: object | null
  name?: string | object | null
  size?: number
}

type Pictured = Entity & { name?: string | object, avatar?: string, tokenImage?: string }

export function EntityMark({ entity, name, size = 36 }: Props) {
  const being = entity as Pictured | null | undefined
  return (
    <span className={`mark mark-${getEntityKind(being) ?? 'npc'}`} style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <span><Portrait src={being?.avatar || being?.tokenImage} name={being?.name || name || '?'} /></span>
    </span>
  )
}
