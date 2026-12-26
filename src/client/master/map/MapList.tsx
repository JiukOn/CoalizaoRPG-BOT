import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import type { useMaps } from './useMaps.ts'
import styles from './Map.module.css'

export default function MapList({ entries, map, open, create, rename, remove }: ReturnType<typeof useMaps>) {
  const [isOpen, setIsOpen] = useState(false)
  const [renaming, setRenaming] = useState<{ id: number, name: string } | null>(null)

  const finish = () => {
    if (renaming?.name.trim()) void rename(renaming.id, renaming.name.trim())
    setRenaming(null)
  }

  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="btn btn-ghost icon-text" onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen}>
        {map.name} <Glyph name="abaixo" size={14} />
      </button>
      {isOpen && (
        <div className={`plate ${styles.maps}`}>
          {entries.map(({ id, name }) => (renaming?.id === id ? (
            <input
              key={id}
              autoFocus
              className="input"
              value={renaming.name}
              aria-label="Nome do mapa"
              onChange={event => setRenaming({ id, name: event.target.value })}
              onKeyDown={event => {
                if (event.key === 'Enter') finish()
                if (event.key === 'Escape') setRenaming(null)
              }}
              onBlur={finish}
            />
          ) : (
            <div key={id}>
              <button type="button" className={`rail-choice ${id === map.id ? 'is-on' : ''}`} onClick={() => { void open(id); setIsOpen(false) }}>
                <Glyph name="mapa" size={18} />
                <span className="truncate">{name}</span>
              </button>
              <button type="button" className="btn btn-ghost btn-icon" aria-label={`Renomear ${name}`} title="Renomear" onClick={() => setRenaming({ id, name })}><Glyph name="lapis" size={16} /></button>
              {entries.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  aria-label={`Excluir ${name}`}
                  title="Excluir"
                  onClick={() => { if (window.confirm(`Excluir o mapa "${name}"? Essa ação não pode ser desfeita.`)) void remove(id) }}
                >
                  <Glyph name="lixeira" size={16} />
                </button>
              )}
            </div>
          )))}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void create()}><Glyph name="mais" size={14} /> Novo mapa</button>
        </div>
      )}
    </div>
  )
}
