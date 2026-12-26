import DialogLayer from '@shared/components/DialogLayer.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import type { Handout } from './useTable.ts'
import styles from './Reveal.module.css'

interface Props {
  handout: Handout
  onClose: () => void
}

export default function HandoutView({ handout: { title, type = 'letter', author, image, content }, onClose }: Props) {
  return (
    <DialogLayer label={title} onClose={onClose} closeOnBackdrop>
      <article className={styles.document} data-type={type}>
        <header>
          <div>
            <h2>{title}</h2>
            {author && <p>Por {author}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar"><Glyph name="fechar" size={18} /></button>
        </header>
        {image && <img src={image} alt={title} />}
        {content && <p className={styles.text}>{content}</p>}
      </article>
    </DialogLayer>
  )
}
