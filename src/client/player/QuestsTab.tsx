import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import type { Quest } from './session.ts'
import type { Handout } from './useTable.ts'
import styles from './Sheet.module.css'

interface Props {
  quests: Quest[]
  handouts: Handout[]
  onOpenHandout: (handout: Handout) => void
}

function QuestCard({ quest: { title, description, status, rewardXp = 0, rewardGold = 0, objectives = [] } }: { quest: Quest }) {
  const rewards = [rewardXp > 0 && `${rewardXp} XP`, rewardGold > 0 && `${rewardGold} moedas`].filter(Boolean)
  return (
    <article className={styles.block}>
      <div className={styles.row}>
        <h3>{title}</h3>
        {status === 'completed' && <span className="text-muted">Concluída</span>}
        {status === 'failed' && <span className="text-muted">Fracassada</span>}
      </div>
      {description && <p>{description}</p>}
      {rewards.length > 0 && <p className="text-muted">Recompensa: {rewards.join(' e ')}</p>}
      {objectives.length > 0 && (
        <ul className={styles.objectives}>
          {objectives.map(({ id, text, completed = false }) => (
            <li key={id}>
              <Glyph name={completed ? 'feito' : 'desligado'} size={16} />
              <span data-done={completed}>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

export default function QuestsTab({ quests, handouts, onOpenHandout }: Props) {
  const [section, setSection] = useState<'quests' | 'handouts'>('quests')
  return (
    <div className={styles.stack}>
      <div className="segmented">
        <button type="button" className={section === 'quests' ? 'is-on' : ''} aria-pressed={section === 'quests'} onClick={() => setSection('quests')}>Missões ({quests.length})</button>
        <button type="button" className={section === 'handouts' ? 'is-on' : ''} aria-pressed={section === 'handouts'} onClick={() => setSection('handouts')}>Documentos ({handouts.length})</button>
      </div>
      {section === 'quests' && (quests.length
        ? quests.map(quest => <QuestCard key={quest.id} quest={quest} />)
        : <p className="text-muted">O Mestre ainda não passou nenhuma missão.</p>)}
      {section === 'handouts' && (handouts.length
        ? handouts.map(handout => (
          <button key={handout.id} type="button" className={styles.document} onClick={() => onOpenHandout(handout)}>
            <strong>{handout.title}</strong>
            {handout.author && <em>De {handout.author}</em>}
            <span className={styles.preview}>{handout.content}</span>
          </button>
        ))
        : <p className="text-muted">Os documentos que o Mestre revelar ficam guardados aqui.</p>)}
    </div>
  )
}
