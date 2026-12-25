import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { getMaxEnr, getMaxHp } from '@shared/utils/attributeRules.js'
import { randomInt } from '../../rules/random.ts'
import { applyRest } from '../../rules/rest.ts'
import type { Losses } from '../../rules/rest.ts'
import styles from './Panels.module.css'

interface Props {
  entity: { hp?: number; enr?: number; attributeLosses?: Losses }
  onClose: () => void
  onRest: (changes: ReturnType<typeof applyRest>['changes'], message: string) => void
}

type Result = ReturnType<typeof applyRest> & { d20: number }

export default function RestPanel({ entity, onClose, onRest }: Props) {
  const [result, setResult] = useState<Result | null>(null)
  const maxHp = getMaxHp(entity)
  const maxEnr = getMaxEnr(entity)
  const hp = entity.hp ?? maxHp
  const enr = entity.enr ?? maxEnr

  function rest() {
    const d20 = randomInt(1, 20, Math.random)
    const outcome = applyRest({ hp, maxHp, enr, maxEnr, attributeLosses: entity.attributeLosses ?? {} }, d20)
    setResult({ ...outcome, d20 })
    onRest(outcome.changes, `descansou: 1d20 = **${d20}** (${outcome.rule.label}). ${outcome.rule.summary}`)
  }

  return (
    <Modal isOpen onClose={onClose} title="Descanso">
      <div className={styles.panel}>
        {result ? (
          <>
            <p className={styles.result}>{result.d20}, {result.rule.label}</p>
            <p>{result.rule.summary}</p>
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
