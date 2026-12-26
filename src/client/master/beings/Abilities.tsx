import { useState } from 'react'
import { BASE_ABILITIES } from '@data/skills/index.ts'
import { ABILITY_GROUPS, listAbilities } from '../../../content/abilities.ts'
import { getAbilityGroup } from '../../../rules/skills.ts'
import { getI18nText } from '../../../rules/text.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import type { Ability } from '../../../rules/skills.ts'
import { addAbility, removeAbility } from './draft.ts'
import styles from './Beings.module.css'

type Group = keyof typeof ABILITY_GROUPS

const OPTIONS = (BASE_ABILITIES as Ability[])
  .map(ability => ({ id: ability.id, name: getI18nText(ability.name), group: getAbilityGroup(ability) as Group }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

export default function Abilities({ value, onChange }: { value: unknown, onChange: (abilities: unknown) => void }) {
  const [chosen, setChosen] = useState('')
  const owned = listAbilities(value)
  const known = new Set(owned.map(({ id }) => id))
  const option = OPTIONS.find(({ id }) => id === chosen)

  const add = () => {
    if (!option) return
    onChange(addAbility(value, option.id, option.group))
    setChosen('')
  }

  return (
    <fieldset className={styles.group}>
      <legend className="input-label">Habilidades</legend>
      {owned.length > 0 && (
        <ul className={styles.owned}>
          {owned.map(({ id, name, group }) => (
            <li key={id}>
              <span><strong>{getI18nText(name)}</strong><small>{ABILITY_GROUPS[group as Group]?.label}</small></span>
              <button type="button" className="btn btn-ghost btn-icon" aria-label={`Tirar ${getI18nText(name)}`} onClick={() => onChange(removeAbility(value, id))}><Glyph name="fechar" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.adding}>
        <select className="input select" aria-label="Nova habilidade" value={chosen} onChange={event => setChosen(event.target.value)}>
          <option value="">Escolha uma habilidade</option>
          {Object.entries(ABILITY_GROUPS).map(([group, { label }]) => {
            const options = OPTIONS.filter(other => other.group === group && !known.has(other.id))
            return options.length > 0 && <optgroup key={group} label={label}>{options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</optgroup>
          })}
        </select>
        <button type="button" className="btn btn-secondary" disabled={!option} onClick={add}><Glyph name="mais" size={16} /> Incluir</button>
      </div>
    </fieldset>
  )
}
