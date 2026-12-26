import { useState } from 'react'
import Library from './Library.tsx'
import { JOURNAL_KEY, TIMELINE_KEY, useStoredList, type Stored } from './stored.ts'
import styles from './Story.module.css'

interface Entry extends Stored {
  content?: string
  inGameDate?: string
}

interface Milestone extends Stored {
  description?: string
  yearOrDate?: string
}

type Tab = 'journal' | 'timeline'

const TAB_NAMES: [Tab, string][] = [['journal', 'Diário'], ['timeline', 'Linha do tempo']]

export default function Journal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('journal')
  const journal = useStoredList<Entry>(JOURNAL_KEY)
  const timeline = useStoredList<Milestone>(TIMELINE_KEY)

  const tabs = (
    <div className="segmented">
      {TAB_NAMES.map(([id, name]) => <button key={id} type="button" className={tab === id ? 'is-on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}
    </div>
  )

  if (tab === 'timeline') {
    return (
      <Library<Milestone>
        key="timeline"
        title="Diário de campanha"
        addLabel="Novo evento"
        emptyText="Nenhum evento ainda. Registre os acontecimentos que marcaram o seu mundo."
        records={timeline.records}
        onReplace={timeline.replace}
        createDraft={() => ({ title: '', description: '', yearOrDate: '' })}
        getSummary={({ yearOrDate }) => yearOrDate ?? ''}
        renderForm={(draft, change) => (
          <>
            <label><span className="input-label">Título</span><input className="input" autoFocus value={draft.title} onChange={event => change({ title: event.target.value })} /></label>
            <label><span className="input-label">Quando foi</span><input className="input" value={draft.yearOrDate ?? ''} onChange={event => change({ yearOrDate: event.target.value })} /></label>
            <label><span className="input-label">O que mudou</span><textarea className="input" rows={7} value={draft.description ?? ''} onChange={event => change({ description: event.target.value })} /></label>
          </>
        )}
        renderRecord={({ title, description, yearOrDate }) => <><h2>{title}</h2>{yearOrDate && <p className="text-muted">{yearOrDate}</p>}<p className={styles.text}>{description}</p></>}
        tabs={tabs}
        onClose={onClose}
      />
    )
  }

  return (
    <Library<Entry>
      key="journal"
      title="Diário de campanha"
      addLabel="Nova página"
      emptyText="O diário está em branco. Só você lê o que escrever aqui."
      records={journal.records}
      onReplace={journal.replace}
      createDraft={() => ({ title: '', content: '', inGameDate: '' })}
      getSummary={({ inGameDate }) => inGameDate ?? ''}
      renderForm={(draft, change) => (
        <>
          <label><span className="input-label">Título</span><input className="input" autoFocus value={draft.title} onChange={event => change({ title: event.target.value })} /></label>
          <label><span className="input-label">Data no jogo</span><input className="input" value={draft.inGameDate ?? ''} onChange={event => change({ inGameDate: event.target.value })} /></label>
          <label><span className="input-label">Texto</span><textarea className="input" rows={9} value={draft.content ?? ''} onChange={event => change({ content: event.target.value })} /></label>
        </>
      )}
      renderRecord={({ title, content, inGameDate }) => <><h2>{title}</h2>{inGameDate && <p className="text-muted">{inGameDate}</p>}<p className={styles.text}>{content}</p></>}
      tabs={tabs}
      onClose={onClose}
    />
  )
}
