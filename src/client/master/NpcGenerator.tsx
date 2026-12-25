import { useState } from 'react'
import Modal from '@shared/components/Modal.jsx'
import { ATTRIBUTE_KEYS } from '../../rules/attributes.ts'
import { MAX_LEVEL } from '../../rules/level.ts'
import { generateNpc } from '../../rules/npcGenerator.ts'
import type { GeneratedNpc } from '../../rules/npcGenerator.ts'
import { npcCatalog } from './acervo.ts'
import styles from './Generators.module.css'

interface Props {
  onClose: () => void
  onAddEntity: (entity: GeneratedNpc & { id: string }) => void
}

const LEVELS = Array.from({ length: MAX_LEVEL }, (_, index) => index + 1)

export default function NpcGenerator({ onClose, onAddEntity }: Props) {
  const [level, setLevel] = useState(1)
  const [classId, setClassId] = useState('')
  const [speciesId, setSpeciesId] = useState('')
  const [npc, setNpc] = useState<GeneratedNpc>(() => generateNpc(npcCatalog, { level: 1 }))

  const classes = npcCatalog.classes.filter(option => option.minLevel <= level)
  const wornIds = Object.values(npc.equipment)
  const equipment = npcCatalog.items.filter(item => wornIds.includes(item.id)).map(item => item.name).join(', ')
  const personality = npcCatalog.personalities.find(option => option.id === npc.personality)

  function draw(next: { level?: number; classId?: string; speciesId?: string } = {}) {
    const request = { level, classId, speciesId, ...next }
    const isAllowed = npcCatalog.classes.some(option => option.id === request.classId && option.minLevel <= request.level)
    if (!isAllowed) request.classId = ''
    setLevel(request.level)
    setClassId(request.classId)
    setSpeciesId(request.speciesId)
    setNpc(generateNpc(npcCatalog, request))
  }

  function add() {
    onAddEntity({ ...npc, name: npc.name.trim() || 'NPC', id: `npc_${crypto.randomUUID()}` })
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Gerar NPC">
      <div className={styles.form}>
        <div className={styles.fields}>
          <label>
            <span className="input-label">Nível</span>
            <select className="input select" value={level} onChange={event => draw({ level: Number(event.target.value) })}>
              {LEVELS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>
            <span className="input-label">Classe</span>
            <select className="input select" value={classId} onChange={event => draw({ classId: event.target.value })}>
              <option value="">Sortear</option>
              {classes.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
          <label>
            <span className="input-label">Espécie</span>
            <select className="input select" value={speciesId} onChange={event => draw({ speciesId: event.target.value })}>
              <option value="">Sortear</option>
              {npcCatalog.species.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
        </div>

        <label>
          <span className="input-label">Nome</span>
          <input className="input" value={npc.name} onChange={event => setNpc({ ...npc, name: event.target.value })} />
        </label>

        <section className={styles.sheet} aria-label="Ficha gerada">
          <div className={styles.attributes}>
            {ATTRIBUTE_KEYS.map(key => (
              <div key={key}>
                <span className="stat-label">{key.toUpperCase()}</span> <span className="stat-value">{npc.attributes[key]}</span>
              </div>
            ))}
          </div>
          <p>Vida {npc.maxHp}, energia {npc.maxEnr}{npc.weaponDamage ? `, dano ${npc.weaponDamage}` : ''}</p>
          {personality && <p>Personalidade: {personality.name}</p>}
          <p>Equipamento: {equipment || 'nenhum'}</p>
        </section>

        <div className={styles.actions}>
          <button type="button" className="btn btn-secondary" onClick={() => draw()}>Sortear de novo</button>
          <button type="button" className="btn btn-primary" onClick={add}>Colocar na mesa</button>
        </div>
      </div>
    </Modal>
  )
}
