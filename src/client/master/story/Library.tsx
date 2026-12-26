import { useState, type ReactNode } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { generateUUID } from '@shared/utils/uuid.js'
import { putRecord, type Stored } from './stored.ts'
import styles from './Story.module.css'

interface Props<T extends Stored> {
  title: string
  addLabel: string
  emptyText: string
  records: T[]
  onReplace: (records: T[]) => boolean
  createDraft: () => Omit<T, 'id'>
  isReady?: (draft: T) => boolean
  getSummary?: (record: T) => string
  renderForm: (draft: T, change: (changes: Partial<T>) => void) => ReactNode
  renderRecord: (record: T, save: (record: T) => void) => ReactNode
  renderActions?: (record: T) => ReactNode
  tabs?: ReactNode
  onClose: () => void
}

export default function Library<T extends Stored>(props: Props<T>) {
  const { title, addLabel, emptyText, records, onReplace, createDraft, isReady, getSummary, renderForm, renderRecord, renderActions, tabs, onClose } = props
  const [selectedId, setSelectedId] = useState(records[0]?.id)
  const [draft, setDraft] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const selected = records.find(({ id }) => id === selectedId)
  const canSave = draft !== null && draft.title.trim() !== '' && (isReady?.(draft) ?? true)

  const replace = (next: T[]) => {
    const saved = onReplace(next)
    setFailed(!saved)
    return saved
  }

  const saveDraft = () => {
    if (!draft || !canSave) return
    const record = { ...draft, title: draft.title.trim() }
    if (!replace(putRecord(records, record))) return
    setSelectedId(record.id)
    setDraft(null)
  }

  const remove = (record: T) => {
    if (!window.confirm(`Excluir "${record.title}"? Essa ação não pode ser desfeita.`)) return
    const next = records.filter(({ id }) => id !== record.id)
    if (replace(next)) setSelectedId(next[0]?.id)
  }

  return (
    <Modal isOpen onClose={onClose} title={title}>
      {tabs}
      <div className={styles.library}>
        <div className={styles.side}>
          <button type="button" className="btn btn-primary" onClick={() => setDraft({ ...createDraft(), id: generateUUID() } as T)}><Glyph name="mais" size={16} /> {addLabel}</button>
          <ul className={styles.list}>
            {records.map(record => (
              <li key={record.id}>
                <button type="button" aria-pressed={!draft && record.id === selectedId} onClick={() => { setSelectedId(record.id); setDraft(null) }}>
                  <strong>{record.title}</strong>
                  {getSummary && <small>{getSummary(record)}</small>}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.detail}>
          {failed && <p role="alert" className={styles.alert}>Não coube na memória do navegador. Exclua uma imagem antiga ou use uma menor.</p>}
          {draft && (
            <form className={styles.form} onSubmit={event => { event.preventDefault(); saveDraft() }}>
              {renderForm(draft, changes => setDraft(current => (current ? { ...current, ...changes } : current)))}
              <div className={styles.buttons}>
                <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={!canSave}>Salvar</button>
              </div>
            </form>
          )}
          {!draft && selected && (
            <article className={styles.record} aria-label={selected.title}>
              {renderRecord(selected, record => { replace(putRecord(records, record)) })}
              <div className={styles.buttons}>
                <button type="button" className="btn btn-ghost" onClick={() => remove(selected)}><Glyph name="lixeira" size={16} /> Excluir</button>
                <button type="button" className="btn btn-secondary" onClick={() => setDraft(selected)}><Glyph name="lapis" size={16} /> Editar</button>
                {renderActions?.(selected)}
              </div>
            </article>
          )}
          {!draft && !selected && <p className="text-muted">{emptyText}</p>}
        </div>
      </div>
    </Modal>
  )
}
