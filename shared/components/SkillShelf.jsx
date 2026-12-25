import { useState } from 'react'
import { Glyph } from '../icons/index.jsx'
import { getCastableSkills, getPassiveSkills } from '../utils/coalizaoSkills.js'

function getSummary(skill) {
  const cost = skill.enrCost > 0 ? `${skill.enrCost} de energia` : skill.otherCost && `Custo: ${skill.otherCost}`
  const duration = skill.turnsDuration > 0 && `Dura ${skill.turnsDuration} turnos`
  return [cost, duration].filter(Boolean).join('. ')
}

export default function SkillShelf({ entity, onUse, emptyText }) {
  const [openId, setOpenId] = useState(null)
  const [notice, setNotice] = useState('')
  const castable = getCastableSkills(entity)
  const passive = getPassiveSkills(entity)

  if (castable.length + passive.length === 0) return <p className="text-muted">{emptyText}</p>

  const renderSkill = (skill, usable) => {
    const expanded = openId === skill.id
    const affordable = (entity.enr ?? 0) >= skill.enrCost
    return (
      <li key={skill.id} className="skill">
        <button className="skill-head" aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : skill.id)}>
          <Glyph name={usable ? skill.icon : 'olho'} size={24} />
          <span>
            <strong>{skill.name}</strong>
            {usable && <small>{getSummary(skill)}</small>}
          </span>
          <Glyph name={expanded ? 'acima' : 'abaixo'} size={14} />
        </button>
        {usable && (
          <button
            className="btn btn-primary btn-sm"
            disabled={!affordable}
            title={affordable ? `Usar ${skill.name}` : 'Energia insuficiente'}
            aria-label={`Usar ${skill.name}`}
            onClick={() => setNotice(onUse(skill) || '')}
          >
            Usar
          </button>
        )}
        {expanded && <p>{skill.desc || 'Esta habilidade ainda não tem descrição.'}</p>}
      </li>
    )
  }

  return (
    <div className="skill-shelf">
      {notice && <p className="skill-notice" role="status">{notice}</p>}
      {castable.length > 0 && <ul>{castable.map(skill => renderSkill(skill, true))}</ul>}
      {passive.length > 0 && (
        <>
          <h3>Passivas</h3>
          <ul>{passive.map(skill => renderSkill(skill, false))}</ul>
        </>
      )}
    </div>
  )
}
