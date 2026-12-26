import type { Handout } from '../../player/useTable.ts'
import reveal from '../../player/Reveal.module.css'
import ImageField from './ImageField.tsx'
import Library from './Library.tsx'
import RevealButton from './RevealButton.tsx'
import { HANDOUTS_KEY, useStoredList } from './stored.ts'
import styles from './Story.module.css'

interface Props {
  isOnline: boolean
  onReveal: (handout: Handout) => unknown
  onClose: () => void
}

const TYPE_NAMES: Record<string, string> = { letter: 'Carta', doc: 'Documento oficial', clue: 'Pista', artifact: 'Ilustração' }

const toRevealed = ({ image, ...handout }: Handout): Handout => (image ? { ...handout, image } : handout)

export default function Handouts({ isOnline, onReveal, onClose }: Props) {
  const { records, replace } = useStoredList<Handout>(HANDOUTS_KEY)
  return (
    <Library<Handout>
      title="Documentos e pistas"
      addLabel="Novo documento"
      emptyText="Nenhum documento ainda. Escreva uma carta ou pista e revele quando o grupo encontrar."
      records={records}
      onReplace={replace}
      createDraft={() => ({ title: '', type: 'letter', author: '', content: '', image: null })}
      getSummary={({ type = 'letter', author }) => author || TYPE_NAMES[type] || ''}
      renderForm={(draft, change) => (
        <>
          <label><span className="input-label">Título</span><input className="input" autoFocus value={draft.title} onChange={event => change({ title: event.target.value })} /></label>
          <div className={styles.fields}>
            <label><span className="input-label">Quem escreveu</span><input className="input" value={draft.author ?? ''} onChange={event => change({ author: event.target.value })} /></label>
            <label>
              <span className="input-label">Aparência</span>
              <select className="input select" value={draft.type ?? 'letter'} onChange={event => change({ type: event.target.value })}>
                {Object.entries(TYPE_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>
          <label><span className="input-label">Texto</span><textarea className="input" rows={8} value={draft.content ?? ''} onChange={event => change({ content: event.target.value })} /></label>
          <ImageField label="Imagem (opcional)" image={draft.image} maxWidth={1200} maxHeight={1200} onChange={image => change({ image })} />
        </>
      )}
      renderRecord={({ title, type = 'letter', author, image, content }) => (
        <div className={reveal.document} data-type={type}>
          <header><div><h2>{title}</h2>{author && <p>Por {author}</p>}</div></header>
          {image && <img src={image} alt={title} />}
          {content && <p className={reveal.text}>{content}</p>}
        </div>
      )}
      renderActions={handout => <RevealButton key={handout.id} label="Revelar aos jogadores" doneLabel="Revelado" isOnline={isOnline} onReveal={() => onReveal(toRevealed({ ...handout, content: handout.content ?? '' }))} />}
      onClose={onClose}
    />
  )
}
