import { getCurrentHp } from '@rules/attributes.ts'
import { useEffect, useRef, useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { DockButton, Panel, usePanels } from '@shared/components/Panels.jsx'
import SkillShelf from '@shared/components/SkillShelf.jsx'
import TurnStrip, { EntityMark } from '@shared/components/TurnStrip.jsx'
import ActionHotbar from '@shared/components/ActionHotbar.jsx'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { castCoalizaoSkill } from '@shared/utils/coalizaoSkills.js'
import { getEntityKind } from '@rules/entity.ts'
import { releaseAbility } from '@rules/abilityUses.ts'
import { spendProjectile } from '@rules/projectiles.ts'
import { wearAttackerWeapon, wearDefenderGear } from '@rules/durability.ts'
import { BASE_ITEMS } from '@data/items/index.js'
import { withVitals } from '@shared/utils/vitals.js'
import { sfx } from '@shared/utils/sfxPlayer.js'
import DiceRollerWidget from '../widgets/DiceRollerWidget.jsx'
import InitiativeTracker from '../combat/InitiativeTracker.jsx'
import CombatResolver from '../combat/CombatResolver.jsx'
import MasterChatWidget from '../chat/MasterChatWidget.jsx'
import { useServer } from '../../context/ServerContext.jsx'
import { classifyD20, rollDie } from '@rules/dice.ts'
import { recordDice } from '@client/master/metrics/tableLog.ts'

const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

export default function MesaDock({ onMap, tableEntities = [], onUpdateTableEntity, focusedTokenId = null, onFocusToken }) {
  const { mapOnly, setMapOnly, open } = usePanels()
  const { sessionCode, broadcast } = useServer()
  const [logEntries, setLogEntries] = useState([])
  const [turn, setTurn] = useState({ order: [], round: 1, currentIndex: 0 })
  const [lastRoll, setLastRoll] = useState(null)
  const rollTimer = useRef(null)

  useEffect(() => {
    const onTurn = (e) => {
      const { order = [], round = 1, currentIndex = 0 } = e.detail || {}
      setTurn({ order, round, currentIndex })
      if (order[currentIndex]) onFocusToken?.(order[currentIndex].id)
    }
    window.addEventListener('vtp:turn_change', onTurn)
    return () => {
      window.removeEventListener('vtp:turn_change', onTurn)
      clearTimeout(rollTimer.current)
    }
  }, [onFocusToken])

  const addLogEntry = (message) => {
    const timestamp = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    setLogEntries(prev => [{ id: Date.now() + Math.random(), timestamp, message }, ...prev].slice(0, 150))
  }

  const rollQuickDie = () => {
    sfx.init()
    sfx.play('dice_roll')
    const value = rollDie(20)
    const { label } = classifyD20(value)
    addLogEntry(`1D20: [${value}], ${label}`)
    recordDice(sessionCode, { author: 'Mestre', diceType: 'd20', raw: [value], modifier: 0 })
    setLastRoll({ value, label })
    clearTimeout(rollTimer.current)
    rollTimer.current = setTimeout(() => setLastRoll(null), 4500)
  }

  const handleApplyDamage = (defenderId, damage) => {
    const entity = tableEntities.find(e =>
      String(e.tableId) === String(defenderId) || String(e.id) === String(defenderId)
    )
    if (!entity || !onUpdateTableEntity) return
    const currentHp = getCurrentHp(entity)
    const newHp = Math.max(0, currentHp - damage)
    onUpdateTableEntity(entity.tableId || entity.id, { hp: newHp })
    addLogEntry(`${getI18nText(entity.name)}: HP ${currentHp} → ${newHp} (−${damage})`)
  }

  const handlePlayerAttack = (attack) => {
    const attacker = tableEntities.find(e => String(e.tableId) === String(attack.attackerId))
    const defender = tableEntities.find(e => String(e.tableId) === String(attack.defenderId))
    if (!attacker || !defender) return
    if (attack.selfDamage > 0) handleApplyDamage(attacker.tableId, attack.selfDamage)
    const shot = attack.attackType === 'ranged' ? spendProjectile(attacker) : null
    if (shot) {
      onUpdateTableEntity?.(attacker.tableId, shot.changes)
      addLogEntry(`${getI18nText(attacker.name)} ${shot.message}`)
    }
    const worn = [
      [attacker, wearAttackerWeapon(attacker, attack, ITEMS_BY_ID)],
      [defender, wearDefenderGear(defender, attack, ITEMS_BY_ID)],
    ]
    for (const [entity, wear] of worn) {
      if (!wear) continue
      onUpdateTableEntity?.(entity.tableId, wear.changes)
      addLogEntry(`${getI18nText(entity.name)}: ${wear.message}`)
    }
  }

  const playerAttackRef = useRef(handlePlayerAttack)
  useEffect(() => { playerAttackRef.current = handlePlayerAttack })
  useEffect(() => {
    const onCombat = (e) => { if (e.detail?.data?.attackRoll) playerAttackRef.current(e.detail.data) }
    const onLog = (e) => addLogEntry(e.detail)
    window.addEventListener('vtp:combat_event', onCombat)
    window.addEventListener('vtp:log', onLog)
    return () => {
      window.removeEventListener('vtp:combat_event', onCombat)
      window.removeEventListener('vtp:log', onLog)
    }
  }, [])

  const focused = withVitals(tableEntities.find(e => String(e.tableId ?? e.id) === String(focusedTokenId)))

  const handleUseSkill = (skill) => {
    const result = castCoalizaoSkill(focused, skill.id)
    sfx.init()
    sfx.play(result.success ? 'turn_alert' : 'combat_miss')
    addLogEntry(result.message.replaceAll('*', ''))
    if (!result.success) return result.message
    if (Object.keys(result.changes).length > 0) onUpdateTableEntity?.(focused.tableId || focused.id, result.changes)
    if (getEntityKind(focused) !== 'hero') return `${skill.name} em ação. Só você vê, no Registro.`
    broadcast('chat_message', { text: result.message, sender: 'Mestre' })
    return `${skill.name} em ação. A mesa já foi avisada.`
  }

  return (
    <>
      {onMap && !mapOnly && (
        <TurnStrip
          {...turn}
          entities={tableEntities}
          onNext={() => window.dispatchEvent(new CustomEvent('vtp:next_turn'))}
          onOpen={() => open('iniciativa')}
        />
      )}

      <Panel id="iniciativa" title="Iniciativa" icon="iniciativa" width={440} keepMounted>
        <InitiativeTracker entities={tableEntities} onLogEntry={addLogEntry} onUpdateEntity={onUpdateTableEntity} />
      </Panel>
      <Panel id="combate" title="Combate" icon="corpo" width={430} keepMounted>
        <CombatResolver entities={tableEntities} onLogEntry={addLogEntry} onApplyDamage={handleApplyDamage} onUpdateEntity={onUpdateTableEntity} />
      </Panel>
      <Panel id="habilidades" title="Habilidades" icon="magia" width={400}>
        {focused ? (
          <>
            <div className="skill-owner">
              <EntityMark entity={focused} size={46} />
              <span><strong>{getI18nText(focused.name)}</strong>{focused.enr} de {focused.maxEnr} de energia</span>
            </div>
            <SkillShelf key={focusedTokenId} entity={focused} onUse={handleUseSkill} onRelease={skill => onUpdateTableEntity?.(focused.tableId || focused.id, { abilityUses: releaseAbility(focused, skill.id) })} emptyText="Esta ficha ainda não tem habilidades." />
          </>
        ) : (
          <p className="text-muted">Clique em alguém no mapa, ou passe o turno, para ver as habilidades de quem está em cena.</p>
        )}
      </Panel>
      <Panel id="dados" title="Dados" icon="d20" width={400} height={460} keepMounted>
        <DiceRollerWidget onLogEntry={addLogEntry} />
      </Panel>
      <Panel id="conversa" title="Conversa" icon="conversa" width={400} height={480} keepMounted>
        <MasterChatWidget onDiceRoll={addLogEntry} />
      </Panel>
      <Panel id="registro" title="Registro" icon="pergaminho" width={400}>
        {logEntries.length === 0 ? (
          <p className="text-muted">Nada aconteceu ainda. Role um dado para começar a história.</p>
        ) : (
          <>
            {logEntries.map(e => (
              <div key={e.id} className="log-entry">
                <span className="log-timestamp">{e.timestamp}</span>
                <span className="log-message">{e.message}</span>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => setLogEntries([])} style={{ alignSelf: 'flex-start', marginTop: 10 }}>
              Limpar registro
            </button>
          </>
        )}
      </Panel>
      <Panel id="atalhos" title="Atalhos" icon="raio" width={400} keepMounted>
        <ActionHotbar docked onExecuteCommand={(cmd) => addLogEntry(`Atalho: ${cmd}`)} />
      </Panel>

      {onMap && mapOnly && (
        <button className="btn btn-primary map-restore" onClick={() => setMapOnly(false)}>
          <Glyph name="reduzir" size={18} /> Mostrar a mesa
        </button>
      )}

      {onMap && !mapOnly && (
        <div className="dock" role="toolbar" aria-label="Painéis da mesa">
          <div className="plate dock-side">
            <DockButton id="iniciativa" icon="iniciativa" label="Iniciativa" badge={turn.order.length} />
            <DockButton id="combate" icon="corpo" label="Combate" />
            <DockButton id="habilidades" icon="magia" label="Habilidades" />
          </div>
          <button className="die-button" onClick={rollQuickDie} aria-label="Rolar 1d20" title="Rolar 1d20">
            <Glyph name="d20" size={38} />
            Rolar
          </button>
          <div className="plate dock-side">
            <DockButton id="dados" icon="d20" label="Dados" />
            <DockButton id="conversa" icon="conversa" label="Conversa" />
            <DockButton id="registro" icon="pergaminho" label="Registro" />
            <DockButton id="atalhos" icon="raio" label="Atalhos" />
          </div>
          {lastRoll && (
            <div className="plate roll-toast" role="status">
              <b>{lastRoll.value}</b> {lastRoll.label}
            </div>
          )}
        </div>
      )}
    </>
  )
}
