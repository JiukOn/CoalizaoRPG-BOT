import { useState } from 'react'
import { getCastableSkills, getPassiveSkills } from '@shared/utils/coalizaoSkills.js'
import { getAbilityUse } from '../../rules/abilityUses.ts'
import { getEnergyCost, type Skill } from '../../rules/skills.ts'
import { Glyph } from './Glyph.tsx'

type Owner = Parameters<typeof getCastableSkills>[0]

interface Props {
  entity: Owner
  emptyText: string
  onUse: (skill: Skill) => string
  onRelease?: (skill: Skill) => void
}

const inTurns = (turns: number) => `${turns} ${turns === 1 ? 'turno' : 'turnos'}`

function summarize(skill: Skill, energyCost: number): string {
  return [
    energyCost > 0 ? `${energyCost} de energia` : skill.otherCost && `Custo: ${skill.otherCost}`,
    skill.turnsDuration > 0 && `Dura ${inTurns(skill.turnsDuration)}`,
    skill.turnsCooldown > 0 && `Recarrega em ${inTurns(skill.turnsCooldown)}`,
    skill.singleUse && 'Uso único',
  ].filter(Boolean).join('. ')
}

function describeWait(entity: NonNullable<Owner>, skill: Skill): string {
  const { cooldown = 0, spent } = getAbilityUse(entity, skill.id)
  if (spent) return 'Já usada'
  return cooldown > 0 ? `Recarregando: ${cooldown}` : ''
}

export default function SkillShelf({ entity, onUse, onRelease, emptyText }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const castable = getCastableSkills(entity)
  const passive = getPassiveSkills(entity)

  if (!entity || castable.length + passive.length === 0) return <p className="text-muted">{emptyText}</p>

  const renderHead = (skill: Skill, icon: string, summary?: string) => {
    const isOpen = openId === skill.id
    return (
      <button type="button" className="skill-head" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : skill.id)}>
        <Glyph name={icon} size={24} />
        <span><strong>{skill.name}</strong>{summary && <small>{summary}</small>}</span>
        <Glyph name={isOpen ? 'acima' : 'abaixo'} size={14} />
      </button>
    )
  }

  const renderDescription = ({ id, desc }: Skill) => openId === id && <p>{desc || 'Esta habilidade ainda não tem descrição.'}</p>

  return (
    <div className="skill-shelf">
      {notice && <p className="skill-notice" role="status">{notice}</p>}
      {castable.length > 0 && (
        <ul>
          {castable.map(skill => {
            const cost = getEnergyCost(entity, skill)
            const wait = describeWait(entity, skill)
            const canPay = (entity.enr ?? 0) >= cost
            return (
              <li key={skill.id} className="skill">
                {renderHead(skill, skill.icon, summarize(skill, cost))}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!canPay || wait !== ''}
                  title={wait || (canPay ? `Usar ${skill.name}` : 'Energia insuficiente')}
                  aria-label={`Usar ${skill.name}`}
                  onClick={() => setNotice(onUse(skill))}
                >
                  {wait || 'Usar'}
                </button>
                {wait && onRelease && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRelease(skill)} aria-label={`Liberar ${skill.name}`}>Liberar</button>}
                {renderDescription(skill)}
              </li>
            )
          })}
        </ul>
      )}
      {passive.length > 0 && (
        <>
          <h3>Passivas</h3>
          <ul>{passive.map(skill => <li key={skill.id} className="skill">{renderHead(skill, 'olho')}{renderDescription(skill)}</li>)}</ul>
        </>
      )}
    </div>
  )
}
