import { useMemo, useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { ATTRIBUTE_KEYS } from '../../rules/attributes.ts'
import type { Attribute, AttributeValues } from '../../rules/attributes.ts'
import { describeCombat, scaleCreature } from '../../rules/creatureForge.ts'
import type { CreatureModel } from '../../rules/creatureForge.ts'
import { toCreatureModels } from './acervo.ts'
import type { CreatureRecord } from './acervo.ts'
import styles from './Generators.module.css'

interface Props {
  creatures: CreatureRecord[]
  onClose: () => void
  onSave: (creature: CreatureRecord) => Promise<void>
}

interface Draft {
  model: CreatureModel
  name: string
  level: number
  attributes: AttributeValues
}

const MAX_CREATURE_LEVEL = 20

function startDraft(model: CreatureModel): Draft {
  return { model, name: `${model.name} (variação)`, level: model.level, attributes: model.attributes }
}

export default function CreatureForge({ creatures, onClose, onSave }: Props) {
  const models = useMemo(() => toCreatureModels(creatures), [creatures])
  const [draft, setDraft] = useState<Draft | null>(() => models[0] ? startDraft(models[0]) : null)
  const [error, setError] = useState('')

  if (!draft) {
    return (
      <Modal isOpen onClose={onClose} title="Forja de criaturas">
        <p>O bestiário ainda não tem uma criatura com atributos para servir de base.</p>
      </Modal>
    )
  }

  const combat = describeCombat(draft.attributes)

  function chooseModel(id: string) {
    const model = models.find(option => option.id === id)
    if (model) setDraft(startDraft(model))
  }

  function changeLevel(current: Draft, level: number) {
    setDraft({ ...current, level, attributes: scaleCreature(current.model, level, models) })
  }

  function changeAttribute(current: Draft, key: Attribute, value: string) {
    setDraft({ ...current, attributes: { ...current.attributes, [key]: Math.max(0, Math.floor(Number(value)) || 0) } })
  }

  async function save(current: Draft) {
    const original = creatures.find(creature => creature.id === current.model.id)
    try {
      await onSave({
        ...original,
        ...current.attributes,
        id: `creature_${crypto.randomUUID()}`,
        name: { 'pt-br': current.name.trim() || current.model.name },
        level: current.level,
      })
      onClose()
    } catch {
      setError('Não consegui salvar a criatura no bestiário. Tente de novo.')
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Forja de criaturas">
      <div className={styles.form}>
        <p className={styles.hint}>Escolha uma criatura do bestiário e o nível. Os atributos acompanham a média das suas criaturas.</p>
        <div className={styles.fields}>
          <label>
            <span className="input-label">Criatura de base</span>
            <select className="input select" value={draft.model.id} onChange={event => chooseModel(event.target.value)}>
              {models.map(model => <option key={model.id} value={model.id}>{model.name} (nível {model.level})</option>)}
            </select>
          </label>
          <label>
            <span className="input-label">Nível</span>
            <select className="input select" value={draft.level} onChange={event => changeLevel(draft, Number(event.target.value))}>
              {Array.from({ length: Math.max(MAX_CREATURE_LEVEL, draft.model.level) }, (_, index) => index + 1)
                .map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        <label>
          <span className="input-label">Nome</span>
          <input className="input" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <div className={styles.attributes}>
          {ATTRIBUTE_KEYS.map(key => (
            <label key={key}>
              <span className="input-label">{key.toUpperCase()}</span>
              <input
                className="input"
                type="number"
                min={0}
                value={draft.attributes[key]}
                onChange={event => changeAttribute(draft, key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <section className={styles.sheet} aria-label="Combate">
          <p>Vida {combat.maxHp}, energia {combat.maxEnr}, dano desarmado {combat.unarmedDamage}</p>
          <p>Defesa física {combat.physicalDefense}, defesa contra energia {combat.energyDefense}</p>
        </section>
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={() => save(draft)}>Salvar no bestiário</button>
        </div>
      </div>
    </Modal>
  )
}
