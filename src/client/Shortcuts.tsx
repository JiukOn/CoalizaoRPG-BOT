import { useCallback, useEffect, useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { loadHotbar, resolveMacroCommand, saveHotbar } from '@shared/utils/actionHotbar.js'
import styles from './Shortcuts.module.css'

interface Shortcut {
  id: number
  label: string
  command: string
}

interface Props {
  being: object | null | undefined
  onRun: (command: string) => void
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export default function Shortcuts({ being, onRun }: Props) {
  const [shortcuts, setShortcuts] = useState(() => loadHotbar() as Shortcut[])
  const [draft, setDraft] = useState<Shortcut | null>(null)

  const run = useCallback((shortcut: Shortcut | undefined) => {
    if (shortcut?.command) onRun(resolveMacroCommand(shortcut.command, being ?? undefined))
  }, [being, onRun])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return
      if (!/^[1-9]$/.test(event.key) || document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      run(shortcuts.find(({ id }) => id === Number(event.key)))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcuts, run])

  const save = () => {
    if (!draft) return
    const saved = { ...draft, label: draft.label.trim() || `Atalho ${draft.id}`, command: draft.command.trim() }
    const next = shortcuts.map(shortcut => (shortcut.id === saved.id ? saved : shortcut))
    setShortcuts(next)
    saveHotbar(next)
    setDraft(null)
  }

  return (
    <>
      <ul className={styles.list}>
        {shortcuts.map(shortcut => (
          <li key={shortcut.id} className={styles.row}>
            <button type="button" className={styles.run} title={shortcut.command} onClick={() => run(shortcut)}>
              <kbd className={styles.key}>{shortcut.id}</kbd>
              <span>{shortcut.label}</span>
            </button>
            <button type="button" className={styles.edit} aria-label={`Editar ${shortcut.label}`} title="Editar" onClick={() => setDraft(shortcut)}><Glyph name="lapis" size={16} /></button>
          </li>
        ))}
      </ul>
      <Modal isOpen={draft !== null} onClose={() => setDraft(null)} title={`Editar atalho ${draft?.id ?? ''}`}>
        {draft && (
          <form className={styles.form} onSubmit={event => { event.preventDefault(); save() }}>
            <label><span className="input-label">Nome</span><input className="input" maxLength={40} value={draft.label} onChange={event => setDraft({ ...draft, label: event.target.value })} /></label>
            <label><span className="input-label">Comando</span><input className="input" value={draft.command} placeholder="/r 1d20+frc" onChange={event => setDraft({ ...draft, command: event.target.value })} /></label>
            <p className="text-muted">Use +frc, +dex, +vit, +int, +crm, +res, +pre ou +enr para somar o bônus da ficha.</p>
            <button type="submit" className="btn btn-primary">Salvar atalho</button>
          </form>
        )}
      </Modal>
    </>
  )
}
