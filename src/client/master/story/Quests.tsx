import { Glyph } from '@shared/icons/index.jsx'
import { generateUUID } from '@shared/utils/uuid.js'
import type { Quest } from '../../player/session.ts'
import Library from './Library.tsx'
import { QUESTS_KEY, toggleObjective, useStoredList } from './stored.ts'
import styles from './Story.module.css'

interface Props {
  onShare: (quests: Quest[]) => void
  onClose: () => void
}

const STATUS_NAMES: Record<string, string> = { active: 'Em andamento', completed: 'Concluída', failed: 'Fracassada' }

const newObjective = () => ({ id: generateUUID(), text: '', completed: false })

const toAmount = (value: string) => Math.max(0, Math.floor(Number(value)) || 0)

export default function Quests({ onShare, onClose }: Props) {
  const { records, replace } = useStoredList<Quest>(QUESTS_KEY, onShare)

  const save = (quests: Quest[]) => replace(quests.map(quest => ({
    ...quest,
    objectives: quest.objectives?.filter(({ text }) => text.trim() !== ''),
  })))

  return (
    <Library<Quest>
      title="Quadro de missões"
      addLabel="Nova missão"
      emptyText="Nenhuma missão ainda. O que você salvar aqui aparece na hora para os jogadores."
      records={records}
      onReplace={save}
      createDraft={() => ({ title: '', description: '', status: 'active', rewardXp: 0, rewardGold: 0, objectives: [newObjective()] })}
      getSummary={({ status = 'active', objectives = [] }) => {
        const done = objectives.filter(({ completed }) => completed).length
        return `${STATUS_NAMES[status] ?? status}${objectives.length ? `, ${done} de ${objectives.length}` : ''}`
      }}
      renderForm={(draft, change) => {
        const objectives = draft.objectives ?? []
        return (
          <>
            <label><span className="input-label">Título</span><input className="input" autoFocus value={draft.title} onChange={event => change({ title: event.target.value })} /></label>
            <label><span className="input-label">Descrição</span><textarea className="input" rows={4} value={draft.description ?? ''} onChange={event => change({ description: event.target.value })} /></label>
            <div className={styles.fields}>
              <label>
                <span className="input-label">Situação</span>
                <select className="input select" value={draft.status ?? 'active'} onChange={event => change({ status: event.target.value })}>
                  {Object.entries(STATUS_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label><span className="input-label">XP</span><input className="input" type="number" min={0} value={draft.rewardXp ?? 0} onChange={event => change({ rewardXp: toAmount(event.target.value) })} /></label>
              <label><span className="input-label">Moedas (₾)</span><input className="input" type="number" min={0} value={draft.rewardGold ?? 0} onChange={event => change({ rewardGold: toAmount(event.target.value) })} /></label>
            </div>
            <fieldset className={styles.objectives}>
              <legend className="input-label">Objetivos</legend>
              {objectives.map((objective, index) => (
                <div key={objective.id}>
                  <input className="input" aria-label={`Objetivo ${index + 1}`} value={objective.text} onChange={event => change({ objectives: objectives.map(other => (other.id === objective.id ? { ...other, text: event.target.value } : other)) })} />
                  <button type="button" className="btn btn-ghost btn-icon" aria-label={`Tirar o objetivo ${index + 1}`} onClick={() => change({ objectives: objectives.filter(({ id }) => id !== objective.id) })}><Glyph name="fechar" size={16} /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => change({ objectives: [...objectives, newObjective()] })}><Glyph name="mais" size={14} /> Outro objetivo</button>
            </fieldset>
          </>
        )
      }}
      renderRecord={(quest, saveQuest) => {
        const rewards = [quest.rewardXp ? `${quest.rewardXp} de XP` : '', quest.rewardGold ? `${quest.rewardGold} ₾` : ''].filter(Boolean)
        return (
          <>
            <h2>{quest.title}</h2>
            {quest.description && <p className={styles.text}>{quest.description}</p>}
            {rewards.length > 0 && <p className="text-muted">Recompensa: {rewards.join(' e ')}</p>}
            <div className={styles.checks}>
              {(quest.objectives ?? []).map(({ id, text, completed = false }) => (
                <label key={id}><input type="checkbox" checked={completed} onChange={() => saveQuest(toggleObjective(quest, id))} /><span>{text}</span></label>
              ))}
            </div>
          </>
        )
      }}
      onClose={onClose}
    />
  )
}
