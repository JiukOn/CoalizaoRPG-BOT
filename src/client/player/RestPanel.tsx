import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getMaxEnr, getMaxHp } from '../../rules/attributes.ts'
import { randomInt } from '../../rules/random.ts'
import { calmMind } from '../../rules/effectTurns.ts'
import type { Entity } from '../../rules/entity.ts'
import { applyRest } from '../../rules/rest.ts'
import styles from './Panels.module.css'

interface Props {
  entity: Entity & { enr?: number }
  onClose: () => void
  onRest: (changes: ReturnType<typeof applyRest>['changes'] & Partial<Entity>, message: string) => void
}

type Result = ReturnType<typeof applyRest> & { d20: number; mind: string[] }

export default function RestPanel({ entity, onClose, onRest }: Props) {
  const [result, setResult] = useState<Result | null>(null)
  const maxHp = getMaxHp(entity)
  const maxEnr = getMaxEnr(entity)
  const hp = entity.hp ?? maxHp
  const enr = entity.enr ?? maxEnr

  function rest() {
    const d20 = randomInt(1, 20, Math.random)
    const outcome = applyRest({ hp, maxHp, enr, maxEnr, attributeLosses: entity.attributeLosses ?? {} }, d20)
    const { id, label, summary } = outcome.rule
    const mind = id === 'good' || id === 'critical' ? calmMind(entity, id) : { changes: {}, messages: [] }
    setResult({ ...outcome, d20, mind: mind.messages })
    onRest({ ...outcome.changes, ...mind.changes }, [`descansou: 1d20 = **${d20}** (${label}). ${summary}`, ...mind.messages].join(' '))
  }

  return (
    <Modal isOpen onClose={onClose} title="Descanso">
      <div className={styles.panel}>
        {result ? (
          <>
            <p className={styles.result}>{result.d20}, {result.rule.label}</p>
            <p>{result.rule.summary}</p>
            {result.mind.map(message => <p key={message}>{message}</p>)}
            <p className="text-muted">Duração: {result.rule.duration}</p>
            <p>Vida {result.changes.hp}/{maxHp}, energia {result.changes.enr}/{maxEnr}</p>
            <button type="button" className="btn btn-primary" onClick={onClose}>Fechar</button>
          </>
        ) : (
          <>
            <p>Um teste de 1d20 decide quanto você recupera e por quanto tempo dorme.</p>
            <p>Vida {hp}/{maxHp}, energia {enr}/{maxEnr}</p>
            <button type="button" className="btn btn-primary" onClick={rest}>Rolar descanso</button>
          </>
        )}
      </div>
    </Modal>
  )
}
