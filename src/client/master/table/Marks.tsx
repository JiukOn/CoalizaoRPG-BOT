import { Glyph } from '@shared/icons/index.jsx'
import { CONDITIONS } from '../../map/conditions.ts'
import styles from './Table.module.css'

interface Props {
  marked: string[]
  onChange: (marked: string[]) => void
}

export default function Marks({ marked, onChange }: Props) {
  return (
    <details>
      <summary>Sinais no mapa{marked.length > 0 && ` (${marked.length})`}</summary>
      <p className="text-muted">Só mostram um anel colorido em volta da peça. Não mudam nenhuma regra.</p>
      <div className={styles.marks}>
        {CONDITIONS.map(({ id, name, icon }) => {
          const isOn = marked.includes(id)
          return (
            <button key={id} type="button" className={`rail-choice ${isOn ? 'is-on' : ''}`} aria-pressed={isOn} onClick={() => onChange(isOn ? marked.filter(other => other !== id) : [...marked, id])}>
              <Glyph name={icon} size={18} /> {name}
            </button>
          )
        })}
      </div>
    </details>
  )
}
