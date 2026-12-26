import { useState } from 'react'
import { Glyph } from '../../ui/Glyph.tsx'
import { effectName, getBlock, getEffects } from '../../../rules/effects.ts'
import { estimateThreat } from '../../../rules/encounter.ts'
import { getNearDeath } from '../../../rules/nearDeath.ts'
import { playSound } from '../../sound/effects.ts'
import StealthControls from '../StealthControls.tsx'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import type { BattleEntry } from './battle.ts'
import styles from './Combat.module.css'
import LootWindow from './LootWindow.tsx'
import NearDeathControls from './NearDeathControls.tsx'
import RewardWindow from './RewardWindow.tsx'
import type { BattleControls } from './useBattle.ts'
import { useTurnTimer } from './useTurnTimer.ts'

interface Props {
  controls: BattleControls
  beings: TableBeing[]
  isOnline: boolean
  onUpdate: UpdateBeing
  onLog: WriteLog
  onAnnounce: (message: string) => void
  onAwardXp: (amount: number, reason: string) => void
}

const ACTIONS = [
  { id: 'main', label: 'Ação Principal', blockedBy: 'action' },
  { id: 'cognitive', label: 'Ação Cognitiva', blockedBy: 'action' },
  { id: 'movement', label: 'Movimentar (1d4)', blockedBy: 'movement' },
] as const

export default function InitiativePanel({ controls, beings, isOnline, onUpdate, onLog, onAnnounce, onAwardXp }: Props) {
  const { battle: { order, round, currentIndex }, late, start, next, end, join } = controls
  const [openWindow, setOpenWindow] = useState<'xp' | 'loot' | null>(null)
  const isFighting = order.length > 0
  const turn = isFighting ? `${round}:${currentIndex}` : null
  const timer = useTurnTimer(turn)

  if (!isFighting) {
    return (
      <div className={styles.idle}>
        <p className="text-muted">{beings.length === 0 ? 'Coloque alguém na mesa para rolar a iniciativa.' : `${beings.length} na mesa, prontos para rolar.`}</p>
        <button type="button" className="btn btn-primary" onClick={start} disabled={beings.length === 0}><Glyph name="d20" size={18} /> Rolar Iniciativa</button>
      </div>
    )
  }

  const threat = estimateThreat(beings)
  const pass = () => {
    playSound('turn_alert')
    next()
  }

  return (
    <div className={styles.panel}>
      <div className={styles.head}>
        <strong>Rodada {round}</strong>
        <span className={styles.threat} data-level={threat.level} title="Estimativa pela vida e pelo dano médio dos dois lados">{threat.label}</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={pass}>Próximo <Glyph name="direita" size={14} /></button>
      </div>
      <div className={styles.tools}>
        <button type="button" className="btn btn-ghost btn-sm" data-ending={timer.isEnding} onClick={timer.changeLimit} title="Tempo do turno: 30, 60, 90 segundos ou desligado">
          <Glyph name="iniciativa" size={16} /> {timer.limit === 0 ? 'Sem tempo' : `${timer.left}s`}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenWindow('loot')}><Glyph name="moedas" size={16} /> Espólio</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenWindow('xp')}><Glyph name="trofeu" size={16} /> Dar XP</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={end}>Encerrar</button>
      </div>
      {late.length > 0 && (
        <div className={styles.late}>
          <span>{late.length === 1 ? 'Alguém chegou depois da rolagem.' : `${late.length} chegaram depois da rolagem.`}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={join}>Incluir na ordem</button>
        </div>
      )}
      <ol className={styles.order}>
        {order.map((entry, index) => (
          <TurnRow
            key={index === currentIndex ? `${entry.id}-${round}` : entry.id}
            entry={entry}
            being={beings.find(({ tableId }) => tableId === entry.id)}
            others={beings}
            isActive={index === currentIndex}
            onUpdate={onUpdate}
            onLog={onLog}
          />
        ))}
      </ol>
      {openWindow === 'xp' && <RewardWindow isOnline={isOnline} onAward={onAwardXp} onClose={() => setOpenWindow(null)} />}
      {openWindow === 'loot' && <LootWindow beings={beings} threat={threat.level} onUpdate={onUpdate} onLog={onLog} onAnnounce={onAnnounce} onClose={() => setOpenWindow(null)} />}
    </div>
  )
}

interface TurnRowProps {
  entry: BattleEntry
  being: TableBeing | undefined
  others: TableBeing[]
  isActive: boolean
  onUpdate: UpdateBeing
  onLog: WriteLog
}

function TurnRow({ entry, being, others, isActive, onUpdate, onLog }: TurnRowProps) {
  const [done, setDone] = useState<string[]>([])
  if (!being) return null
  const block = getBlock(being)
  const effects = getEffects(being)
  const toggle = (id: string) => setDone(current => (current.includes(id) ? current.filter(other => other !== id) : [...current, id]))

  return (
    <li data-active={isActive}>
      <div className={styles.turn}>
        <b>{entry.initiativeTotal}</b>
        <strong>{entry.name}</strong>
        {!isActive && effects.length > 0 && <small>{effects.length === 1 ? '1 efeito' : `${effects.length} efeitos`}</small>}
      </div>
      <NearDeathControls being={being} onUpdate={onUpdate} onLog={onLog} />
      {block && <p className={styles.blocked} role="status">{block.reason}: {block.action ? 'não pode agir' : 'não pode se mover'}</p>}
      {being.stealth?.active && <StealthControls entity={being} others={others} onUpdate={onUpdate} onLog={onLog} />}
      {isActive && !getNearDeath(being) && (
        <div className={styles.checks}>
          {ACTIONS.map(({ id, label, blockedBy }) => (
            <label key={id}><input type="checkbox" checked={done.includes(id)} disabled={Boolean(block?.[blockedBy])} onChange={() => toggle(id)} /> {label}</label>
          ))}
        </div>
      )}
      {isActive && effects.length > 0 && (
        <p className="text-muted">{effects.map(effect => `${effectName(effect)}${effect.turnsRemaining == null ? '' : ` (${effect.turnsRemaining}t)`}`).join(', ')}</p>
      )}
    </li>
  )
}
