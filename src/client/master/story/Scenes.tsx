import type { Scene } from '../../player/SceneView.tsx'
import ImageField from './ImageField.tsx'
import Library from './Library.tsx'
import RevealButton from './RevealButton.tsx'
import { SCENES_KEY, useStoredList, type Stored } from './stored.ts'
import styles from './Story.module.css'

interface Props {
  isOnline: boolean
  onReveal: (scene: Scene) => unknown
  onClose: () => void
}

type StoredScene = Scene & Stored

const REMOVED_IDS = new Set<string | number>(['s1', 's2', 's3', 's4'])

export default function Scenes({ isOnline, onReveal, onClose }: Props) {
  const { records, replace } = useStoredList<StoredScene>(SCENES_KEY)
  return (
    <Library<StoredScene>
      title="Cenas ilustradas"
      addLabel="Nova cena"
      emptyText="Nenhuma cena ainda. Escolha uma imagem e mostre em tela cheia para os jogadores."
      records={records.filter(({ id }) => !REMOVED_IDS.has(id))}
      onReplace={replace}
      createDraft={() => ({ title: '', subtitle: '', description: '', imageUrl: '' })}
      isReady={({ imageUrl }) => Boolean(imageUrl)}
      getSummary={({ subtitle }) => subtitle ?? ''}
      renderForm={(draft, change) => (
        <>
          <label><span className="input-label">Título</span><input className="input" autoFocus value={draft.title} onChange={event => change({ title: event.target.value })} /></label>
          <label><span className="input-label">Lugar (opcional)</span><input className="input" value={draft.subtitle ?? ''} onChange={event => change({ subtitle: event.target.value })} /></label>
          <label><span className="input-label">Narração (opcional)</span><textarea className="input" rows={3} value={draft.description ?? ''} onChange={event => change({ description: event.target.value })} /></label>
          <ImageField label="Imagem" image={draft.imageUrl} maxWidth={1920} maxHeight={1080} onChange={image => change({ imageUrl: image ?? '' })} />
        </>
      )}
      renderRecord={({ title, subtitle, description, imageUrl }) => (
        <>
          <h2>{title}</h2>
          {subtitle && <p className="text-muted">{subtitle}</p>}
          {imageUrl && <img className={styles.scene} src={imageUrl} alt={title} />}
          {description && <p className={styles.text}>{description}</p>}
        </>
      )}
      renderActions={scene => <RevealButton key={scene.id} label="Mostrar aos jogadores" doneLabel="Mostrada" isOnline={isOnline} onReveal={() => onReveal(scene)} />}
      onClose={onClose}
    />
  )
}
