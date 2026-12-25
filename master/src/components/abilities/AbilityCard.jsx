/* AbilityCard.jsx — Ability display card with full details */
import { Clock, Zap, Star, BookOpen } from '@shared/icons/index.jsx'
import { ABILITY_GROUPS, formatRequirements, getAbilityClassName, getAbilityGroup } from '@shared/utils/abilityCatalog.js'
import { useLanguage } from '../../context/LanguageContext.jsx'

export default function AbilityCard({ ability, onSelect, onContextMenu }) {
  const { t, locale } = useLanguage()
  const group = getAbilityGroup(ability)
  const color = ABILITY_GROUPS[group]?.color || 'var(--accent-primary)'
  const catLabel = ABILITY_GROUPS[group]?.label || group
  const requirements = formatRequirements(ability, locale)
  const name = t(ability.name)
  const desc = t(ability.description)

  return (
    <div
      className="entity-card"
      onClick={() => onSelect?.(ability)}
      onContextMenu={(e) => onContextMenu?.(e, ability)}
      style={{ cursor: 'pointer' }}
    >
      <div className="entity-card-header">
        <div className="entity-avatar" style={{ background: `${color}18`, color, fontSize: '1.1rem' }}>
          <Zap size={18} />
        </div>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <div className="entity-card-name">{name}</div>
          <div className="entity-card-type">
            {group === 'legacy' ? (getAbilityClassName(ability, locale) || catLabel) : ABILITY_GROUPS[ability.category]?.label || catLabel}
          </div>
        </div>
        <span className="badge" style={{ background: `${color}18`, color, fontSize: '0.82rem', flexShrink: 0 }}>
          {catLabel}
        </span>
      </div>

      {desc && (
        <p style={{
          fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4, marginTop: 6,
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}>
          {desc}
        </p>
      )}

      <div className="entity-card-stats" style={{ marginTop: 6 }}>
        {t(ability.cost) && t(ability.cost) !== '—' && (
          <span className="entity-stat"><span className="entity-stat-label"><Zap size={10} /></span>{t(ability.cost)}</span>
        )}
        {t(ability.test) && t(ability.test) !== '—' && (
          <span className="entity-stat"><span className="entity-stat-label">TESTE</span>{t(ability.test)}</span>
        )}
        {t(ability.duration) && t(ability.duration) !== '—' && (
          <span className="entity-stat"><span className="entity-stat-label"><Clock size={10} /></span>{t(ability.duration)}</span>
        )}
        {ability.turns_duration > 0 && (
          <span className="entity-stat"><span className="entity-stat-label"><Clock size={10} /></span>{ability.turns_duration} turnos</span>
        )}
        {requirements && (
          <span className="entity-stat"><span className="entity-stat-label"><Star size={10} /></span>{requirements}</span>
        )}
      </div>
    </div>
  )
}
