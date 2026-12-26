import { useCallback, useEffect, useRef, useState } from 'react'
import DockButton from '../../ui/DockButton.tsx'
import Panel from '../../ui/Panel.tsx'
import { usePanels } from '../../ui/usePanels.ts'
import SkillShelf from '../../ui/SkillShelf.tsx'
import { EntityMark } from '../../ui/EntityMark.tsx'
import TurnStrip from '../../ui/TurnStrip.tsx'
import { Glyph } from '../../ui/Glyph.tsx'
import { castSkill } from '../../../content/abilities.ts'
import { getEntityName } from '../../../rules/text.ts'
import { generateUUID } from '../../uuid.ts'
import { withVitals } from '../../../rules/tableEntity.ts'
import { releaseAbility } from '../../../rules/abilityUses.ts'
import { getCurrentHp } from '../../../rules/attributes.ts'
import { getEntityKind } from '../../../rules/entity.ts'
import { describeFreeRoll, rollFree } from '../../../rules/freeRoll.ts'
import Shortcuts from '../../Shortcuts.tsx'
import { playSound } from '../../sound/effects.ts'
import CombatPanel from '../combat/CombatPanel.tsx'
import InitiativePanel from '../combat/InitiativePanel.tsx'
import type { BattleControls } from '../combat/useBattle.ts'
import { useServer } from '../connection/useServer.ts'
import { recordDice } from '../metrics/tableLog.ts'
import type { TableBeing, UpdateBeing } from './being.ts'
import OraclePanel from '../../chat/OraclePanel.tsx'
import RollRequests from './RollRequests.tsx'
import ChatPanel from './ChatPanel.tsx'
import DicePanel from './DicePanel.tsx'
import { clock, MASTER } from './messages.ts'
import { useMasterChat } from './useMasterChat.ts'
import { usePlayerAttacks } from './usePlayerAttacks.ts'

interface Props {
  onMap: boolean
  beings: TableBeing[]
  controls: BattleControls
  focusedId: string | number | null
  onUpdate: UpdateBeing
}

interface LogEntry {
  id: string
  time: string
  message: string
}

const LOG_LIMIT = 150
const TOAST_MS = 4500

export default function Dock({ onMap, beings, controls, focusedId, onUpdate }: Props) {
  const { mapOnly, setMapOnly, open } = usePanels()
  const { sessionCode, isOnline, players, broadcast, sendCommand, sheets, catalog, rollRequests } = useServer()
  const { battle, next } = controls
  const [log, setLog] = useState<LogEntry[]>([])
  const [isAsking, setIsAsking] = useState(false)
  const [lastRoll, setLastRoll] = useState<{ value: number, label: string } | null>(null)
  const toast = useRef<ReturnType<typeof setTimeout>>(undefined)
  const names = players.map(({ name }) => name)
  const chat = useMasterChat({ sessionCode, isOnline, names, broadcast, sendCommand })

  const writeLog = useCallback((message: string) => {
    setLog(entries => [{ id: generateUUID(), time: clock(), message }, ...entries].slice(0, LOG_LIMIT))
  }, [])

  const damage = (tableId: number, amount: number) => {
    const being = beings.find(other => other.tableId === tableId)
    if (!being) return
    const before = getCurrentHp(being)
    const hp = Math.max(0, before - amount)
    onUpdate(tableId, { hp })
    writeLog(`${getEntityName(being.name)}: vida de ${before} para ${hp} (menos ${amount}).`)
  }

  usePlayerAttacks(beings, onUpdate, damage, writeLog)

  useEffect(() => {
    const listen = (event: Event) => writeLog((event as CustomEvent<string>).detail)
    window.addEventListener('vtp:log', listen)
    return () => {
      window.removeEventListener('vtp:log', listen)
      clearTimeout(toast.current)
    }
  }, [writeLog])

  const announce = (text: string) => { if (isOnline) broadcast('chat_message', { text, sender: MASTER }) }

  const rollD20 = () => {
    const roll = rollFree({ sides: 20 })
    playSound('dice_roll')
    writeLog(describeFreeRoll(MASTER, roll).replaceAll('*', ''))
    recordDice(sessionCode, { author: MASTER, diceType: 'd20', raw: roll.raw, modifier: 0 })
    setLastRoll({ value: roll.result, label: roll.classification?.label ?? '' })
    clearTimeout(toast.current)
    toast.current = setTimeout(() => setLastRoll(null), TOAST_MS)
  }

  const chosen = beings.find(({ tableId }) => String(tableId) === String(focusedId))
  const focused = chosen && withVitals(chosen)

  const lastOracle = chat.messages.findLast(({ answer }) => answer?.comando === 'oraculo' && answer.quem === MASTER)?.answer ?? null

  const runShortcut = (command: string) => {
    if (chat.run(command)) open('conversa')
  }

  const useSkill = (skill: { id: string, name: string }) => {
    if (!focused) return ''
    const { success, message, changes } = castSkill(focused, skill.id)
    playSound(success ? 'turn_alert' : 'combat_miss')
    writeLog(message.replaceAll('*', ''))
    if (!success) return message
    if (Object.keys(changes).length > 0) onUpdate(focused.tableId, changes)
    if (getEntityKind(focused) !== 'hero') return `${skill.name} em ação. Só você vê, no Registro.`
    announce(message)
    return `${skill.name} em ação. ${isOnline ? 'A mesa já foi avisada.' : 'Está no Registro.'}`
  }

  return (
    <>
      {onMap && !mapOnly && <TurnStrip {...battle} entities={beings} onNext={() => { playSound('turn_alert'); next() }} onOpen={() => open('iniciativa')} />}

      <Panel id="iniciativa" title="Iniciativa" icon="iniciativa" width={440} keepMounted>
        <InitiativePanel
          controls={controls}
          beings={beings}
          isOnline={isOnline}
          onUpdate={onUpdate}
          onLog={writeLog}
          onAnnounce={announce}
          onAwardXp={(amount, reason) => {
            broadcast('award_xp', { amount, reason })
            writeLog(`Cada jogador recebeu ${amount} de XP${reason ? `: ${reason}` : ''}.`)
          }}
        />
      </Panel>
      <Panel id="combate" title="Combate" icon="corpo" width={430} keepMounted>
        <CombatPanel beings={beings} sessionCode={sessionCode} onUpdate={onUpdate} onDamage={damage} onLog={writeLog} />
      </Panel>
      <Panel id="habilidades" title="Habilidades" icon="magia" width={400}>
        {!focused && <p className="text-muted">Clique em alguém no mapa, ou passe o turno, para ver as habilidades de quem está em cena.</p>}
        {focused && (
          <>
            <div className="skill-owner">
              <EntityMark entity={focused} size={46} />
              <span><strong>{getEntityName(focused.name)}</strong>{focused.enr} de {focused.maxEnr} de energia</span>
            </div>
            <SkillShelf
              key={focused.tableId}
              entity={focused}
              onUse={useSkill}
              onRelease={(skill: { id: string }) => onUpdate(focused.tableId, { abilityUses: releaseAbility(focused, skill.id) })}
              emptyText="Esta ficha ainda não tem habilidades."
            />
          </>
        )}
      </Panel>
      <Panel id="dados" title="Dados" icon="d20" width={400} height={460} keepMounted>
        <div className="segmented" style={{ marginBottom: 14, flexShrink: 0 }}>
          <button type="button" className={isAsking ? '' : 'is-on'} aria-pressed={!isAsking} onClick={() => setIsAsking(false)}>Rolar</button>
          <button type="button" className={isAsking ? 'is-on' : ''} aria-pressed={isAsking} onClick={() => setIsAsking(true)}>Pedir teste</button>
        </div>
        {isAsking
          ? <RollRequests {...rollRequests} players={players} onRequest={request => broadcast('roll_request', request)} onCancel={id => broadcast('roll_request_cancel', { id })} />
          : <DicePanel sessionCode={sessionCode} onLog={writeLog} />}
      </Panel>
      <Panel id="conversa" title="Conversa" icon="conversa" width={400} height={480} keepMounted>
        <ChatPanel messages={chat.messages} names={names} catalog={catalog} tabs={sheets?.abas ?? []} onSubmit={chat.run} onClear={chat.clear} />
      </Panel>
      <Panel id="oraculo" title="Oráculo" icon="mente" width={400}>
        <OraclePanel isBotHere={catalog !== null} lastAnswer={lastOracle} onAsk={sendCommand} />
      </Panel>
      <Panel id="registro" title="Registro" icon="pergaminho" width={400}>
        {log.length === 0 && <p className="text-muted">Nada aconteceu ainda. Role um dado para começar a história.</p>}
        {log.map(({ id, time, message }) => <div key={id} className="log-entry"><span className="log-timestamp">{time}</span><span className="log-message">{message}</span></div>)}
        {log.length > 0 && <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', marginTop: 10 }} onClick={() => setLog([])}>Limpar registro</button>}
      </Panel>
      <Panel id="atalhos" title="Atalhos" icon="raio" width={400} keepMounted>
        <Shortcuts being={focused} onRun={runShortcut} />
      </Panel>

      {onMap && mapOnly && <button type="button" className="btn btn-primary map-restore" onClick={() => setMapOnly(false)}><Glyph name="reduzir" size={18} /> Mostrar a mesa</button>}

      {onMap && !mapOnly && (
        <div className="dock" role="toolbar" aria-label="Painéis da mesa">
          <div className="plate dock-side">
            <DockButton id="iniciativa" icon="iniciativa" label="Iniciativa" badge={battle.order.length} />
            <DockButton id="combate" icon="corpo" label="Combate" />
            <DockButton id="habilidades" icon="magia" label="Habilidades" />
            <DockButton id="oraculo" icon="mente" label="Oráculo" />
          </div>
          <button type="button" className="die-button" onClick={rollD20} aria-label="Rolar 1d20" title="Rolar 1d20"><Glyph name="d20" size={38} />Rolar</button>
          <div className="plate dock-side">
            <DockButton id="dados" icon="d20" label="Dados" />
            <DockButton id="conversa" icon="conversa" label="Conversa" />
            <DockButton id="registro" icon="pergaminho" label="Registro" />
            <DockButton id="atalhos" icon="raio" label="Atalhos" />
          </div>
          {lastRoll && <div className="plate roll-toast" role="status"><b>{lastRoll.value}</b> {lastRoll.label}</div>}
        </div>
      )}
    </>
  )
}
