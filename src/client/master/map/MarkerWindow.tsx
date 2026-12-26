import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { generateUUID } from '@shared/utils/uuid.js'
import { getMarkerType, MARKER_TYPES } from '../../map/markers.ts'
import type { Point } from '../../map/view.ts'
import type { MapMarker } from './tableMap.ts'
import styles from './Map.module.css'

interface Props {
  place: Point
  marker?: MapMarker
  onSave: (marker: MapMarker) => void
  onDelete: (id: string) => void
  onClose: () => void
}

export default function MarkerWindow({ place, marker, onSave, onDelete, onClose }: Props) {
  const [type, setType] = useState(marker?.type ?? 'secret')
  const [title, setTitle] = useState(marker?.title ?? '')
  const [description, setDescription] = useState(marker?.description ?? '')
  const [difficulty, setDifficulty] = useState(marker?.dc == null ? '' : String(marker.dc))
  const [revealed, setRevealed] = useState(marker?.revealed ?? false)
  const { defaultTitle } = getMarkerType(type)

  const save = () => {
    onSave({
      ...(marker ?? { id: generateUUID(), x: Math.round(place.x), y: Math.round(place.y) }),
      type,
      title: title.trim() || defaultTitle,
      description: description.trim(),
      dc: difficulty === '' ? null : Number(difficulty),
      revealed,
    })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title={marker ? 'Editar marcador' : 'Novo marcador'}>
      <form className={styles.form} onSubmit={event => { event.preventDefault(); save() }}>
        <div className={styles.choices} role="group" aria-label="Tipo de marcador">
          {MARKER_TYPES.map(option => <button key={option.id} type="button" className={`rail-choice ${type === option.id ? 'is-on' : ''}`} aria-pressed={type === option.id} onClick={() => setType(option.id)}><Glyph name={option.icon} size={20} /> {option.label}</button>)}
        </div>
        <div className={styles.fields}>
          <label><span className="input-label">Título</span><input className="input" autoFocus value={title} placeholder={defaultTitle} onChange={event => setTitle(event.target.value)} /></label>
          <label><span className="input-label">Dificuldade</span><input className="input" type="number" value={difficulty} placeholder="Sem teste" onChange={event => setDifficulty(event.target.value)} /></label>
        </div>
        <label><span className="input-label">Notas do Mestre</span><textarea className="input" rows={3} value={description} onChange={event => setDescription(event.target.value)} /></label>
        <label className={styles.check}><input type="checkbox" checked={revealed} onChange={event => setRevealed(event.target.checked)} /> Mostrar o marcador e o título aos jogadores</label>
        <div className={styles.buttons}>
          {marker && <button type="button" className="btn btn-ghost" onClick={() => { onDelete(marker.id); onClose() }}><Glyph name="lixeira" size={16} /> Excluir</button>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary">Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
