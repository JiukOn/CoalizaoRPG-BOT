import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getSpeciesName } from '@shared/utils/catalogNames.js'
import { getEntityName, getI18nText } from '@shared/utils/entityFormatting.js'
import { playSound } from '../../sound.ts'
import { getElementName } from '../catalog/labels.ts'
import { useRecords, type CatalogRecord } from '../catalog/records.ts'
import styles from './Story.module.css'

export interface Dialogue {
  speakerName: string
  speakerAvatar: string | null
  speakerRole: string
  text: string
  emotion: string
}

interface Props {
  isOnline: boolean
  onSpeak: (dialogue: Dialogue) => void
  onClose: () => void
}

const MOODS = [
  ['neutral', 'Neutro'],
  ['friendly', 'Amigável'],
  ['angry', 'Ameaçador'],
  ['mysterious', 'Misterioso'],
] as const

const byName = (a: CatalogRecord, b: CatalogRecord) => getEntityName(a.name).localeCompare(getEntityName(b.name), 'pt-BR')

function describeSpeaker(record: CatalogRecord): string {
  if (record.species) return getSpeciesName(record.species)
  return record.element ? getElementName(record.element) : getI18nText(record.role)
}

export default function Speech({ isOnline, onSpeak, onClose }: Props) {
  const groups = [
    { id: 'npc', label: 'NPCs', records: useRecords('npcs').records },
    { id: 'creature', label: 'Criaturas', records: useRecords('creatures').records },
    { id: 'hero', label: 'Heróis', records: useRecords('characters').records },
  ]
  const [chosen, setChosen] = useState('')
  const [text, setText] = useState('')
  const [emotion, setEmotion] = useState<string>('neutral')
  const speaker = groups.flatMap(({ id, records }) => (records ?? []).map(record => ({ key: `${id}:${record.id}`, record }))).find(({ key }) => key === chosen)?.record

  const speak = () => {
    if (!speaker || !text.trim()) return
    playSound('notification')
    onSpeak({
      speakerName: getEntityName(speaker.name),
      speakerAvatar: String(speaker.avatar || speaker.tokenImage || '') || null,
      speakerRole: describeSpeaker(speaker),
      text: text.trim(),
      emotion,
    })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Fala de NPC">
      <form className={`${styles.form} ${styles.small}`} onSubmit={event => { event.preventDefault(); speak() }}>
        <label>
          <span className="input-label">Quem fala</span>
          <select className="input select" value={chosen} onChange={event => setChosen(event.target.value)}>
            <option value="">Escolha alguém</option>
            {groups.map(({ id, label, records }) => (
              <optgroup key={id} label={label}>
                {[...(records ?? [])].sort(byName).map(record => <option key={record.id} value={`${id}:${record.id}`}>{getEntityName(record.name)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label><span className="input-label">O que diz</span><textarea className="input" rows={4} value={text} onChange={event => setText(event.target.value)} /></label>
        <div className="segmented" role="group" aria-label="Tom da fala">
          {MOODS.map(([id, name]) => <button key={id} type="button" className={emotion === id ? 'is-on' : ''} aria-pressed={emotion === id} onClick={() => setEmotion(id)}>{name}</button>)}
        </div>
        {!isOnline && <p className="text-muted">O servidor está desligado, então a fala aparece só para você.</p>}
        <button type="submit" className="btn btn-primary" disabled={!speaker || !text.trim()}><Glyph name="enviar" size={16} /> Mostrar a fala</button>
      </form>
    </Modal>
  )
}
