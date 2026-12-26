import { useState } from 'react'
import { Glyph } from '../icons/index.jsx'
import { getAbilityUse } from '../../src/rules/abilityUses.ts'
import { getCastableSkills, getEnergyCost, getPassiveSkills } from '../utils/coalizaoSkills.js'

function getSummary(skill, energyCost) {
  const cost = energyCost > 0 ? `${energyCost} de energia` : skill.otherCost && `Custo: ${skill.otherCost}`
  const duration = skill.turnsDuration > 0 && `Dura ${skill.turnsDuration} turnos`
  const cooldown = skill.turnsCooldown > 0 && `Recarrega em ${skill.turnsCooldown} ${skill.turnsCooldown === 1 ? 'turno' : 'turnos'}`
  return [cost, duration, cooldown, skill.singleUse && 'Uso único'].filter(Boolean).join('. ')
}

/** @param {any} props */
export default function SkillShelf({ entity, onUse, onRelease, emptyText }) {
  const [openId, setOpenId] = useState(null)
  const [notice, setNotice] = useState('')
  const castable = getCastableSkills(entity)
  const passive = getPassiveSkills(entity)

  if (castable.length + passive.length === 0) return <p className="text-muted">{emptyText}</p>

  const renderSkill = (skill, usable) => {
    const expanded = openId === skill.id
    const { cooldown, spent } = getAbilityUse(entity, skill.id)
    const waiting = spent ? 'Já usada' : cooldown > 0 ? `Recarregando: ${cooldown}` : ''
    const affordable = (entity.enr ?? 0) >= getEnergyCost(entity, skill)
    return (
      <li key={skill.id} className="skill">
        <button className="skill-head" aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : skill.id)}>
          <Glyph name={usable ? skill.icon : 'olho'} size={24} />
          <span>
            <strong>{skill.name}</strong>
            {usable && <small>{getSummary(skill, getEnergyCost(entity, skill))}</small>}
          </span>
          <Glyph name={expanded ? 'acima' : 'abaixo'} size={14} />
        </button>
        {usable && (
          <button
            className="btn btn-primary btn-sm"
            disabled={!affordable || waiting !== ''}
            title={waiting || (affordable ? `Usar ${skill.name}` : 'Energia insuficiente')}
            aria-label={`Usar ${skill.name}`}
            onClick={() => setNotice(onUse(skill) || '')}
          >
            {waiting || 'Usar'}
          </button>
        )}
        {usable && waiting && onRelease && (
          <button className="btn btn-ghost btn-sm" onClick={() => onRelease(skill)} aria-label={`Liberar ${skill.name}`}>Liberar</button>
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
