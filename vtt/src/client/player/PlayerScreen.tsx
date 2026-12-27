import { useCallback, useEffect, useMemo, useState } from 'react'
import DiceThrow from '../ui/DiceThrow.tsx'
import ErrorBoundary from '../ui/ErrorBoundary.tsx'
import DockButton from '../ui/DockButton.tsx'
import Panel from '../ui/Panel.tsx'
import PanelsProvider from '../ui/PanelsProvider.tsx'
import { usePanels } from '../ui/usePanels.ts'
import SkillShelf from '../ui/SkillShelf.tsx'
import TurnStrip from '../ui/TurnStrip.tsx'
import { Glyph } from '../ui/Glyph.tsx'
import { castSkill } from '../../content/abilities.ts'
import { calculateCover } from '../../rules/cover.ts'
import { withVitals } from '../../rules/tableEntity.ts'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { METERS_PER_SQUARE } from '../../rules/pathfinding.ts'
import { fileUrl } from '../serverAddress.ts'
import Settings from '../Settings.tsx'
import Shortcuts from '../Shortcuts.tsx'
import SpokenLine from '../SpokenLine.tsx'
import { playSound } from '../sound/effects.ts'
import ActionBar from './ActionBar.tsx'
import AttackPanel from './AttackPanel.tsx'
import type { ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import OraclePanel from '../chat/OraclePanel.tsx'
import AskedRolls from './AskedRolls.tsx'
import RewardNotice from './RewardNotice.tsx'
import Chat from './Chat.tsx'
import HandoutView from './HandoutView.tsx'
import ItemsTab from './ItemsTab.tsx'
import LevelUp from './LevelUp.tsx'
import PlayerMap from './map/PlayerMap.tsx'
import { placeOf } from '../map/tokens.ts'
import Merchant from './Merchant.tsx'
import QuestsTab from './QuestsTab.tsx'
import RestPanel from './RestPanel.tsx'
import SceneView from './SceneView.tsx'
import SheetTab from './SheetTab.tsx'
import Workshop from './Workshop.tsx'
import { askBot, parseActionCommand, parseBotCommand } from './commands.ts'
import { findMyHero, tableIdOf, type PlayerSession } from './session.ts'
import type { ConnectionStatus } from './useConnection.ts'
import { useWakeLock } from '../useWakeLock.ts'
import { useNotes } from './useNotes.ts'
import { useTable } from './useTable.ts'
import styles from './Sheet.module.css'

interface Props {
  session: PlayerSession
  onDisconnect: () => void
}

type Window = 'levelUp' | 'rest' | 'merchant' | 'workshop' | 'settings'
type SheetSection = 'ficha' | 'missoes' | 'notas'

const PANELS = ['ficha', 'itens', 'conversa', 'oraculo', 'ataque', 'atalhos', 'habilidades']
const SECTIONS: [SheetSection, string][] = [['ficha', 'Ficha'], ['missoes', 'Missões'], ['notas', 'Notas']]
const STATUS_LABELS: Record<ConnectionStatus, string> = { connected: 'Conectado', reconnecting: 'Reconectando', error: 'Sem conexão' }
const MAX_DAMAGE = 100

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export default function PlayerScreen(props: Props) {
  return (
    <PanelsProvider storageKey="vtt_paineis_jogador">
      <PlayerTable {...props} />
    </PanelsProvider>
  )
}

function PlayerTable({ session, onDisconnect }: Props) {
  const { playerName } = session
  const { open: openPanel, close: closePanel, modeOf } = usePanels()
  const {
    table: { order, round, currentIndex, entityMap, mapData, quests },
    catalog, askedRolls, reward, setReward, status, problem, retry, latency, log, pings, handouts, handout, scene, dialogue, diceThrow, attackResult, restReport,
    send, act, report, leave, measureLatency, setPings, setHandout, setScene, setDialogue, setDiceThrow, setAttackResult, setRestReport, clearLog,
  } = useTable(session)
  const [section, setSection] = useState<SheetSection>('ficha')
  const [openWindow, setOpenWindow] = useState<Window | null>(null)
  const [aimedId, setAimedId] = useState<string | number | null>(null)
  const notes = useNotes(session.notes ?? '', status === 'connected', text => send('notes_save', { notes: text }))

  useWakeLock(true)

  const entities = useMemo(() => Object.values(entityMap), [entityMap])
  const heroRecord = findMyHero(entityMap, session)
  const hero = useMemo(() => heroRecord && withVitals(heroRecord), [heroRecord])
  const heroId = hero && String(tableIdOf(hero))
  const others = entities.filter(entity => String(tableIdOf(entity)) !== heroId)
  const target = aimedId === null ? null : others.find(entity => String(tableIdOf(entity)) === String(aimedId)) ?? null
  const targetId = target && tableIdOf(target)

  const reach = useMemo(() => {
    const gridSize = mapData?.gridConfig.size
    if (!hero || !target || !gridSize) return { distance: null, cover: null }
    const [from, to] = [placeOf(hero), placeOf(target)]
    return {
      distance: Math.hypot(to.x - from.x, to.y - from.y) / gridSize * METERS_PER_SQUARE,
      cover: mapData.wallSegments?.length ? calculateCover(from, to, mapData.wallSegments, gridSize) : null,
    }
  }, [hero, target, mapData])

  const inBattle = order.some(entry => entry.initiativeTotal != null)
  const isMyTurn = inBattle && heroId !== null && String(order[currentIndex]?.id) === heroId
  const isMapOnly = PANELS.every(id => modeOf(id) === 'closed')
  const closeWindow = () => setOpenWindow(null)
  const openSkills = () => openPanel('habilidades')

  const say = (text: string, whisperTo?: string) => {
    const isSent = send('chat_message', { text, timestamp: new Date().toISOString(), ...(whisperTo ? { target: whisperTo, isWhisper: true } : {}) })
    if (!isSent) report('Sem conexão com a mesa. Sua mensagem não foi enviada.')
  }

  const ask = (command: ComandoDoBot) => {
    const note = askBot(command, content => send('bot_perguntar', content))
    if (note) report(note)
  }

  const lastOracle = log.findLast(entry => entry.kind === 'bot' && entry.answer.comando === 'oraculo' && entry.answer.quem === playerName)

  const rollAsked = (id: string, tendency: string | null) => {
    if (send('roll_request_answer', { id, tendency })) playSound('dice_roll')
    else report('Sem conexão com a mesa. Tente de novo quando ela voltar.')
  }

  const runShortcut = (command: string) => {
    const action: PlayerActionInput | null = parseActionCommand(command)
    const question = parseBotCommand(command)
    if (action) act(action)
    else if (question) ask(question)
    else say(command)
  }

  const useSkill = (skill: { id: string, name: string }) => {
    const { success, message } = castSkill(hero, skill.id)
    playSound(success ? 'turn_alert' : 'combat_miss')
    if (!success) return message
    act({ kind: 'skill', skillId: skill.id, targetId })
    return `${skill.name} em ação. A mesa já foi avisada.`
  }

  const applyDamage = (id: string | number | undefined, amount: number, name?: string) => {
    const victim = entities.find(entity => entity.tableId === id || entity.id === id || (name !== undefined && entity.name === name))
    if (!victim || !(amount > 0)) return
    send('apply_damage', { data: { targetId: tableIdOf(victim), amount: Math.min(MAX_DAMAGE, Math.max(1, Math.round(amount))) } })
    playSound('combat_hit')
  }

  const callAttention = useCallback(() => {
    if (!hero) return
    const ping = { ...placeOf(hero), color: '#7cc2ab', author: playerName }
    send('map_ping', { data: ping })
    setPings(current => [...current, { ...ping, startTime: Date.now() }])
  }, [hero, playerName, send, setPings])

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 't' || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
      callAttention()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [callAttention])

  const exit = () => {
    notes.flush()
    leave()
    onDisconnect()
  }

  const statusTitle = status === 'connected' && latency !== null ? `Conectado, ${latency} ms` : STATUS_LABELS[status]

  return (
    <div className="player-shell">
      <div className="player-map">
        <ErrorBoundary>
          <PlayerMap
            mapData={mapData}
            imageAddress={mapData?.image ? fileUrl(mapData.image, session.wsUrl) : null}
            myEntity={hero}
            entityMap={entityMap}
            wsSend={send}
            pings={pings}
            onPingsChange={setPings}
            playerName={playerName}
            targetedEntityId={targetId}
            onSelectTarget={id => setAimedId(current => (current === id ? null : id))}
          />
        </ErrorBoundary>
      </div>

      {inBattle && <TurnStrip order={order} currentIndex={currentIndex} round={round} entities={entities} meId={heroId} />}

      <div className="player-top">
        <span />
        <div className="plate">
          <span className="btn-icon" style={{ display: 'grid', placeItems: 'center' }} role="status" aria-label={STATUS_LABELS[status]} title={statusTitle}>
            <Glyph name={status === 'connected' ? 'rede' : 'semRede'} color={status === 'connected' ? 'var(--hero)' : 'var(--color-danger)'} />
          </span>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setOpenWindow('settings')} title="Configurações" aria-label="Configurações"><Glyph name="ajustes" /></button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={exit} title="Sair da sessão" aria-label="Sair da sessão"><Glyph name="sair" /></button>
        </div>
      </div>

      {status !== 'connected' && (
        <div className="plate connection-notice" role="alert">
          <p>{status === 'error'
            ? `${problem} Saia da sessão e entre de novo.`
            : `A conexão com a mesa caiu, e estou tentando voltar. ${problem || 'Se demorar, peça o link novo ao Mestre.'}`}</p>
          {status === 'reconnecting' && <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>Tentar agora</button>}
        </div>
      )}

      {reward && <RewardNotice text={reward} onClose={() => setReward('')} />}

      {hero && <AskedRolls requests={askedRolls} hero={hero} onRoll={rollAsked} />}

      {hero ? (
        <ActionBar
          entity={hero}
          onAction={act}
          aim={target && { id: tableIdOf(target), name: target.name, ...reach }}
          canAct={!inBattle || isMyTurn}
          onOpenSkills={openSkills}
          onOpenCombat={() => openPanel('ataque')}
          onOpenHotbar={() => openPanel('atalhos')}
        />
      ) : (
        <div className="plate map-empty">
          <h2>{playerName}, a mesa já abriu</h2>
          <p className="text-muted">Falta o Mestre colocar seu herói no mapa. Assim que ele chegar, suas ações aparecem aqui.</p>
        </div>
      )}

      <Panel id="ficha" title={hero?.name || 'Ficha'} icon="ficha" width={400}>
        <div className="segmented" style={{ marginBottom: 14, flexShrink: 0 }}>
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" className={section === id ? 'is-on' : ''} aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
          ))}
        </div>
        <ErrorBoundary key={section}>
          {section === 'ficha' && <SheetTab entity={hero} onAction={act} onLevelUp={() => setOpenWindow('levelUp')} onRest={() => setOpenWindow('rest')} onOpenSkills={openSkills} />}
          {section === 'missoes' && <QuestsTab quests={quests} handouts={handouts} onOpenHandout={setHandout} />}
          {section === 'notas' && (
            <label className={styles.stack}>
              <span className="text-muted">{notes.isSaved ? 'Suas anotações ficam guardadas no servidor da mesa.' : 'Guardando...'}</span>
              <textarea className={`input ${styles.notes}`} value={notes.notes} onChange={event => notes.write(event.target.value)} aria-label="Anotações" placeholder="Pistas, nomes, promessas..." />
            </label>
          )}
        </ErrorBoundary>
      </Panel>

      <Panel id="habilidades" title="Habilidades" icon="magia" width={400}>
        <SkillShelf
          entity={hero}
          onUse={useSkill}
          emptyText={hero ? 'Sua ficha ainda não tem habilidades. O Mestre pode incluir pela tela de Personagens.' : 'Suas habilidades aparecem quando o Mestre colocar seu herói na mesa.'}
        />
      </Panel>

      <Panel id="itens" title="Itens" icon="mochila" width={420}>
        <ErrorBoundary>
          <ItemsTab entity={hero} onAction={act} onOpenMerchant={() => setOpenWindow('merchant')} onOpenWorkshop={() => setOpenWindow('workshop')} />
        </ErrorBoundary>
      </Panel>

      <Panel id="conversa" title="Conversa" icon="conversa" width={420} height={560} keepMounted>
        <Chat
          log={log}
          entity={hero}
          playerName={playerName}
          names={['Mestre', ...others.map(({ name = '' }) => name)].filter(Boolean)}
          catalog={catalog}
          onAction={act}
          onSay={say}
          onAsk={ask}
          onNote={report}
          onClear={clearLog}
          onMeasure={measureLatency}
          onDamage={applyDamage}
        />
      </Panel>

      <Panel id="oraculo" title="Oráculo" icon="mente" width={400}>
        <OraclePanel
          isBotHere={catalog !== null}
          lastAnswer={lastOracle?.kind === 'bot' ? lastOracle.answer : null}
          onAsk={command => send('bot_perguntar', command)}
        />
      </Panel>

      <Panel id="ataque" title="Ataque completo" icon="corpo" width={380}>
        <AttackPanel
          entity={hero}
          targets={others}
          targetId={String(targetId ?? '')}
          result={attackResult}
          onClearResult={() => setAttackResult(null)}
          onAction={act}
          onAttack={(id, attackType) => send('attack_request', { data: { targetId: id, attackType } })}
          onOpenSkills={openSkills}
        />
      </Panel>

      <Panel id="atalhos" title="Atalhos" icon="comando" width={380} keepMounted>
        <Shortcuts being={hero} onRun={runShortcut} />
      </Panel>

      <nav className="plate player-tabs" aria-label="Áreas do jogador">
        <button type="button" className={`dock-button ${isMapOnly ? 'is-on' : ''}`} aria-pressed={isMapOnly} onClick={() => PANELS.forEach(closePanel)}>
          <Glyph name="mapa" size={22} /><span>Mapa</span>
        </button>
        <DockButton id="ficha" icon="ficha" label="Ficha" />
        <DockButton id="itens" icon="mochila" label="Itens" />
        <DockButton id="conversa" icon="conversa" label="Conversa" />
        <DockButton id="oraculo" icon="mente" label="Oráculo" />
      </nav>

      {diceThrow && <DiceThrow dice={diceThrow} onFinish={() => setDiceThrow(null)} />}
      {handout && <HandoutView handout={handout} onClose={() => setHandout(null)} />}
      {scene && <SceneView scene={scene} onClose={() => setScene(null)} />}
      {dialogue && <SpokenLine dialogue={dialogue} onClose={() => setDialogue(null)} />}
      {openWindow === 'settings' && <Settings onClose={closeWindow} />}
      {hero && openWindow === 'levelUp' && (
        <LevelUp
          onClose={closeWindow}
          entity={hero}
          onApply={increases => {
            playSound('turn_alert')
            act({ kind: 'levelUp', increases })
          }}
        />
      )}
      {hero && openWindow === 'rest' && (
        <RestPanel entity={hero} report={restReport} onRest={() => act({ kind: 'rest' })} onClose={() => { closeWindow(); setRestReport(null) }} />
      )}
      {hero && openWindow === 'merchant' && <Merchant onClose={closeWindow} entity={hero} onAction={act} />}
      {hero && openWindow === 'workshop' && <Workshop onClose={closeWindow} entity={hero} onAction={act} />}
    </div>
  )
}
