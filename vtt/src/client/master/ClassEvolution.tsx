import { useState } from 'react'
import { CLASS_DATA } from '@data/classes/index.ts'
import { getAbilityName } from '../../content/abilities.ts'
import { getClassName } from '../../content/names.ts'
import { getEntityName, getI18nText } from '../../rules/text.ts'
import { ATTRIBUTE_KEYS } from '../../rules/attributes.ts'
import { TRANSEVOLUTIONS, canTransevolve, evolve, getBaseSum, listEvolutions } from '../../rules/evolution.ts'
import type { Evolver } from '../../rules/evolution.ts'
import styles from './Generators.module.css'

type Hero = Evolver & { name?: string | object | null }

interface Props {
  hero: Hero
  onSave: (changes: Record<string, unknown>) => void
  onClose: () => void
}

export function canEvolve(hero: Hero): boolean {
  return canTransevolve(hero) || listEvolutions(hero, CLASS_DATA).length > 0
}

const formatMultiplier = (value: number) => String(value).replace('.', ',')

export default function ClassEvolution({ hero, onSave, onClose }: Props) {
  const [chosen, setChosen] = useState('')
  const evolutions = listEvolutions(hero, CLASS_DATA)
  const target = evolutions.find(({ id }) => id === chosen)
  const isTransevolving = evolutions.length === 0

  function confirm() {
    onSave(target ? evolve(hero, target) : { evolution: chosen })
  }

  return (
    <div className={styles.form}>
      <p className={styles.hint}>
        {isTransevolving
          ? `Soma de atributos base: ${getBaseSum(hero)}, acima de 43. O VTT guarda a categoria, e a classe e a habilidade novas são combinadas com o Mestre.`
          : `${getEntityName(hero.name)} troca os multiplicadores, mantém o Legado de ${getClassName(hero.classId)} e ganha o novo.`}
      </p>
      <fieldset className={styles.targets} style={{ maxHeight: '50vh' }}>
        <legend>{isTransevolving ? 'Categoria' : 'Nova classe'}</legend>
        {evolutions.map(option => (
          <label key={option.id} style={{ alignItems: 'flex-start' }}>
            <input type="radio" name="evolution" checked={chosen === option.id} onChange={() => setChosen(option.id)} />
            <span>
              <strong>{getEntityName(option.name)}</strong>
              <br />
              {getI18nText(option.description)}
              <br />
              {option.legacyAbilityId ? `Legado: ${getAbilityName(option.legacyAbilityId)}` : 'Esta classe ainda não tem Legado.'}
              <br />
              {ATTRIBUTE_KEYS.map(key => `${key.toUpperCase()} ${formatMultiplier(option.multipliers[key])}`).join(', ')}
            </span>
          </label>
        ))}
        {isTransevolving && TRANSEVOLUTIONS.map(option => (
          <label key={option.id} style={{ alignItems: 'flex-start' }}>
            <input type="radio" name="evolution" checked={chosen === option.id} onChange={() => setChosen(option.id)} />
            <span><strong>{option.name}</strong><br />{option.text}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles.actions}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" disabled={!chosen} onClick={confirm}>{isTransevolving ? 'TransEvoluir' : 'Evoluir'}</button>
      </div>
    </div>
  )
}
