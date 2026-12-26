import { memo, useState } from 'react'
import Portrait from '@shared/components/Portrait.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getCurrentHp, getMaxHp } from '../../../rules/attributes.ts'
import { getEntityKind } from '../../../rules/entity.ts'
import { tokenScale } from '../../../rules/size.ts'
import { CONDITIONS } from '../../map/conditions.ts'
import { placeOf } from '../../map/tokens.ts'
import type { MapBeing } from './useMapTools.ts'
import styles from './Map.module.css'

interface Props {
  being: MapBeing
  gridSize: number
  isHeld: boolean
  isSelected: boolean
  showsSight: boolean
}

const LOOKS = {
  hero: { color: '#7cc2ab', shape: 'var(--hexagon)' },
  npc: { color: '#dcb765', shape: 'polygon(20% 0, 100% 0, 100% 80%, 80% 100%, 0 100%, 0 20%)' },
  creature: { color: '#e4573d', shape: 'var(--diamond)' },
}
const BONE = '#efe6d4'
const GOOD = '#9bbf74'
const WORN = '#dcb765'
const BAD = '#e4573d'

function lifeColor(share: number) {
  if (share > 60) return GOOD
  return share > 30 ? WORN : BAD
}

function Token({ being, gridSize, isHeld, isSelected, showsSight }: Props) {
  const { color, shape } = LOOKS[getEntityKind(being) ?? 'npc']
  const { x, y } = placeOf(being)
  const size = Math.round(gridSize * tokenScale(being.size))
  const maxHp = getMaxHp(being)
  const hp = maxHp ? getCurrentHp(being) : null
  const share = hp === null ? 0 : Math.max(0, Math.min(100, hp / maxHp * 100))
  const [seenHp, setSeenHp] = useState(hp)
  const [change, setChange] = useState<{ amount: number, count: number } | null>(null)
  const conditions = CONDITIONS.filter(({ id }) => being.conditions?.includes(id))
  const effects = being.effects?.length ?? 0

  if (hp !== seenHp) {
    setSeenHp(hp)
    if (hp !== null && seenHp !== null) setChange(current => ({ amount: hp - seenHp, count: (current?.count ?? 0) + 1 }))
  }

  return (
    <div className={styles.token} style={{ left: x, top: y, width: size, height: size, zIndex: isHeld ? 30 : isSelected ? 20 : 10 }}>
      {showsSight && being.visionRadius ? <div className={styles.sight} style={{ width: being.visionRadius * gridSize * 2, height: being.visionRadius * gridSize * 2, borderColor: color }} /> : null}
      {conditions.map((condition, index) => <div key={condition.id} className={styles.ring} style={{ inset: -4 - index * 4, borderColor: condition.color }} />)}
      {hp !== null && <div className={styles.life}><span style={{ width: `${share}%`, background: lifeColor(share) }} /></div>}
      {change && (
        <strong key={change.count} className={styles.change} style={{ color: change.amount > 0 ? GOOD : BAD, fontSize: Math.max(15, size * 0.38) }} onAnimationEnd={() => setChange(null)}>
          {change.amount > 0 ? `+${change.amount}` : change.amount}
        </strong>
      )}
      <div className={styles.frame} style={{ padding: Math.max(2, Math.round(size * (isSelected ? 0.09 : 0.06))), background: isSelected || isHeld ? BONE : color, clipPath: shape }}>
        <div className={styles.portrait} style={{ clipPath: shape, fontSize: Math.round(size * 0.52) }}>
          <Portrait src={being.avatar} name={being.name} />
        </div>
      </div>
      {effects > 0 && <span className={styles.count} title={`${effects} ${effects === 1 ? 'efeito ativo' : 'efeitos ativos'}`}>{effects}</span>}
      <div className={styles.caption}>
        <span className={styles.name} style={{ maxWidth: Math.max(90, size * 1.7), fontSize: Math.max(13, Math.round(gridSize * 0.2)) }}>{getEntityName(being.name)}</span>
        {conditions.length > 0 && <span className={styles.signs}>{conditions.map(({ id, icon, name }) => <span key={id} title={name}><Glyph name={icon} size={16} /></span>)}</span>}
      </div>
    </div>
  )
}

export default memo(Token)
