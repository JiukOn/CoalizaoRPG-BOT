import Modal from '@shared/components/Modal.jsx'
import type { RestReport } from '../../protocol/playerActions.ts'
import type { Entity } from '../../rules/entity.ts'
import styles from './Panels.module.css'

interface Props {
  entity: Entity & { enr?: number }
  report: RestReport | null
  onRest: () => void
  onClose: () => void
}

export default function RestPanel({ entity: { hp, maxHp, enr, maxEnr }, report, onRest, onClose }: Props) {
  return (
    <Modal isOpen onClose={onClose} title="Descanso">
      <div className={styles.panel}>
        {report ? (
          <>
            <p className={styles.result}>{report.d20}, {report.label}</p>
            <p>{report.summary}</p>
            {report.mind.map(message => <p key={message}>{message}</p>)}
            <p className="text-muted">Duração: {report.duration}</p>
            <p>Vida {report.hp}/{maxHp}, energia {report.enr}/{maxEnr}</p>
            <button type="button" className="btn btn-primary" onClick={onClose}>Fechar</button>
          </>
        ) : (
          <>
            <p>Um teste de 1d20 decide quanto você recupera e por quanto tempo dorme.</p>
            <p>Vida {hp}/{maxHp}, energia {enr}/{maxEnr}</p>
            <button type="button" className="btn btn-primary" onClick={onRest}>Rolar descanso</button>
          </>
        )}
      </div>
    </Modal>
  )
}
