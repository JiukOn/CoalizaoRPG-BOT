import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { generateDungeon } from '../../rules/dungeon.ts'
import type { Dungeon } from '../../rules/dungeon.ts'
import { toCreatureModels } from './acervo.ts'
import type { CreatureRecord } from './acervo.ts'
import styles from './Generators.module.css'

interface Props {
  mapSize: number
  cell: number
  loadCreatures: () => Promise<CreatureRecord[]>
  onGenerate: (dungeon: Dungeon) => void
  onClose: () => void
}

const ROOM_OPTIONS = [3, 4, 5, 6, 7, 8, 9, 10]
const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, index) => index + 1)
const LEVEL_RANGE = 1

export default function DungeonGenerator({ mapSize, cell, loadCreatures, onGenerate, onClose }: Props) {
  const [rooms, setRooms] = useState(6)
  const [level, setLevel] = useState(1)

  async function generate() {
    const creatures = toCreatureModels(await loadCreatures().catch(() => []))
      .filter(creature => Math.abs(creature.level - level) <= LEVEL_RANGE)
      .map(creature => creature.name)
    onGenerate(generateDungeon({ size: mapSize, cell, rooms, creatures }))
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Gerar masmorra">
      <div className={styles.form}>
        <p className={styles.hint}>
          As paredes atuais do mapa serão trocadas pelas da masmorra. Cada sala recebe uma nota que só o Mestre vê, com uma criatura sugerida do bestiário.
        </p>
        <div className={styles.fields}>
          <label>
            <span className="input-label">Salas</span>
            <select className="input select" value={rooms} onChange={event => setRooms(Number(event.target.value))}>
              {ROOM_OPTIONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>
            <span className="input-label">Nível do grupo</span>
            <select className="input select" value={level} onChange={event => setLevel(Number(event.target.value))}>
              {LEVEL_OPTIONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={generate}>Gerar masmorra</button>
        </div>
      </div>
    </Modal>
  )
}
