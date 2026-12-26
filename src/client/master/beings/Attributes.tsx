import { ATTRIBUTES, calculateFinalValue, getBonus, type Attribute, type AttributeValues } from '../../../rules/attributes.ts'
import styles from './Beings.module.css'

interface Props {
  values: AttributeValues
  multipliers?: Partial<AttributeValues>
  locked?: Attribute[]
  onChange: (values: AttributeValues) => void
}

const formatMultiplier = (value: number) => value.toLocaleString('pt-BR')

export default function Attributes({ values, multipliers, locked = [], onChange }: Props) {
  return (
    <div className={styles.attributes}>
      {ATTRIBUTES.map(({ key, name, abbr }) => {
        const multiplier = multipliers?.[key] ?? 1
        const final = calculateFinalValue(values[key], multiplier)
        return (
          <label key={key} title={name} data-boosted={multiplier > 1}>
            <span>{abbr}{multipliers && <small>×{formatMultiplier(multiplier)}</small>}</span>
            <input className="input" type="number" min={0} aria-label={name} disabled={locked.includes(key)} value={values[key]} onChange={event => onChange({ ...values, [key]: Math.max(0, Math.floor(Number(event.target.value) || 0)) })} />
            <small>{multipliers ? `${formatMultiplier(final)}, bônus +${getBonus(final)}` : `bônus +${getBonus(final)}`}</small>
          </label>
        )
      })}
    </div>
  )
}
