import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { generateUUID } from '@shared/utils/uuid.js'
import styles from './Windows.module.css'

interface Macro {
  id: string
  label: string
  command: string
  color: string
}

interface Props {
  onPick: (command: string) => void
}

const STORAGE_KEY = 'vtt_player_macros'
const FIRST_COLOR = '#7cc2ab'
const FIRST_MACROS: Macro[] = [
  { id: 'm1', label: 'Percepção', command: '/r 1d20+int [Teste de Percepção]', color: FIRST_COLOR },
  { id: 'm2', label: 'Furtividade', command: '/r 1d20+dex [Teste de Furtividade]', color: '#b98ba6' },
  { id: 'm3', label: 'Atletismo', command: '/r 1d20+frc [Teste de Atletismo]', color: '#dcb765' },
]

function readMacros(): Macro[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return Array.isArray(saved) ? saved : FIRST_MACROS
  } catch {
    return FIRST_MACROS
  }
}

export default function Macros({ onPick }: Props) {
  const [macros, setMacros] = useState(readMacros)
  const [isEditing, setIsEditing] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(macros))
    } catch (error) {
      console.warn('Não consegui guardar os atalhos da conversa:', error)
    }
  }, [macros])

  return (
    <div className={styles.macros}>
      {macros.map(({ id, label, command, color }) => (
        <button key={id} type="button" className="btn btn-ghost btn-sm" style={{ '--macro': color } as CSSProperties} title={command} onClick={() => onPick(command)}>{label}</button>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIsEditing(true)}><Glyph name="mais" size={12} /> Editar atalhos</button>
      {isEditing && (
        <MacroEditor
          macros={macros}
          onAdd={macro => setMacros(current => [...current, macro])}
          onRemove={removedId => setMacros(current => current.filter(({ id }) => id !== removedId))}
          onClose={() => setIsEditing(false)}
        />
      )}
    </div>
  )
}

interface EditorProps {
  macros: Macro[]
  onAdd: (macro: Macro) => void
  onRemove: (id: string) => void
  onClose: () => void
}

function MacroEditor({ macros, onAdd, onRemove, onClose }: EditorProps) {
  const [label, setLabel] = useState('')
  const [command, setCommand] = useState('')
  const [color, setColor] = useState(FIRST_COLOR)

  const add = (event: FormEvent) => {
    event.preventDefault()
    onAdd({ id: generateUUID(), label: label.trim(), command: command.trim(), color })
    setLabel('')
    setCommand('')
  }

  return (
    <Modal isOpen onClose={onClose} title="Atalhos da conversa">
      <div className={styles.window}>
        {macros.length === 0 && <p className="text-muted">Você ainda não tem atalhos.</p>}
        <ul className={styles.list}>
          {macros.map(macro => (
            <li key={macro.id}>
              <span><strong>{macro.label}</strong><small>{macro.command}</small></span>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => onRemove(macro.id)} aria-label={`Apagar ${macro.label}`}><Glyph name="lixeira" size={16} /></button>
            </li>
          ))}
        </ul>
        <form className={styles.window} onSubmit={add}>
          <div className={styles.colorful}>
            <input className="input" value={label} onChange={event => setLabel(event.target.value)} aria-label="Nome do atalho" placeholder="Nome do atalho" />
            <input type="color" value={color} onChange={event => setColor(event.target.value)} aria-label="Cor do atalho" />
          </div>
          <input className="input" value={command} onChange={event => setCommand(event.target.value)} aria-label="Comando do atalho" placeholder="/r 1d20+3 [Ataque]" />
          <button type="submit" className="btn btn-primary" disabled={!label.trim() || !command.trim()}>Adicionar atalho</button>
        </form>
      </div>
    </Modal>
  )
}
