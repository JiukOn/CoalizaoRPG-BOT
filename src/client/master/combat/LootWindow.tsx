import { useState } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import Modal from '@shared/components/Modal.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getEntityKind } from '../../../rules/entity.ts'
import { THREAT_LABELS, type ThreatLevel } from '../../../rules/encounter.ts'
import type { Item } from '../../../rules/equipment.ts'
import { generateLoot, type Loot } from '../../../rules/loot.ts'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import styles from './Combat.module.css'

interface Props {
  beings: TableBeing[]
  threat: ThreatLevel | null
  onUpdate: UpdateBeing
  onLog: WriteLog
  onAnnounce: (message: string) => void
  onClose: () => void
}

const LEVELS = Object.entries(THREAT_LABELS) as [ThreatLevel, string][]
const MAX_ENEMIES = 20

const describeCells = (cells: number) => (cells === 1 ? '1 Célula de Energia' : `${cells} Células de Energia`)

function describe({ money, cells, items }: Loot) {
  return [`${money} ₾`, describeCells(cells), ...items.map(({ name }) => getEntityName(name))].join(', ')
}

export default function LootWindow({ beings, threat, onUpdate, onLog, onAnnounce, onClose }: Props) {
  const heroes = beings.filter(being => getEntityKind(being) === 'hero')
  const [enemies, setEnemies] = useState(() => Math.max(1, beings.length - heroes.length))
  const [level, setLevel] = useState<ThreatLevel>(threat ?? 'moderate')
  const [loot, setLoot] = useState(() => generateLoot(enemies, level, BASE_ITEMS as Item[]))
  const [heroId, setHeroId] = useState('')
  const hero = heroes.find(({ tableId }) => String(tableId) === heroId)

  const reroll = (count: number, danger: ThreatLevel) => {
    setEnemies(count)
    setLevel(danger)
    setLoot(generateLoot(count, danger, BASE_ITEMS as Item[]))
  }

  const deliver = () => {
    const message = hero ? `**${getEntityName(hero.name)}** recebeu o espólio: ${describe(loot)}.` : `Espólio do combate: ${describe(loot)}.`
    if (hero) {
      const money = (Number(hero.money ?? hero.credits) || 0) + loot.money
      onUpdate(hero.tableId, { money, credits: money, inventory: [...(hero.inventory ?? []), ...loot.items] })
    }
    onLog(message.replaceAll('*', ''))
    onAnnounce(message)
    onClose()
  }

  return (
    <Modal isOpen onClose={onClose} title="Espólio">
      <div className={styles.window}>
        <div className={styles.fields}>
          <label><span className="input-label">Inimigos derrotados</span><input className="input" type="number" min={1} max={MAX_ENEMIES} value={enemies} onChange={event => reroll(Math.min(MAX_ENEMIES, Math.max(1, Math.floor(Number(event.target.value)) || 1)), level)} /></label>
          <label>
            <span className="input-label">Perigo</span>
            <select className="input select" value={level} onChange={event => reroll(enemies, event.target.value as ThreatLevel)}>
              {LEVELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>
        <ul className={styles.loot}>
          <li><strong>{loot.money} ₾</strong></li>
          <li>{describeCells(loot.cells)}</li>
          {loot.items.map((item, index) => <li key={`${index}-${item.id}`}>{getEntityName(item.name)}</li>)}
        </ul>
        <label>
          <span className="input-label">Quem recebe</span>
          <select className="input select" value={heroId} onChange={event => setHeroId(event.target.value)}>
            <option value="">Só anunciar, o grupo divide</option>
            {heroes.map(({ tableId, name }) => <option key={tableId} value={tableId}>{getEntityName(name)}</option>)}
          </select>
        </label>
        {hero && <p className="text-muted">O dinheiro e os itens entram na ficha. As células de energia, anote à parte.</p>}
        <div className={styles.fields}>
          <button type="button" className="btn btn-secondary" onClick={() => reroll(enemies, level)}>Sortear de novo</button>
          <button type="button" className="btn btn-primary" onClick={deliver}>{hero ? 'Entregar' : 'Anunciar'}</button>
        </div>
      </div>
    </Modal>
  )
}
