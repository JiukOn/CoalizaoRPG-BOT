import { useState } from 'react'
import { useCampaign } from '@master/context/CampaignContext.jsx'
import { useLocalStorage } from '@shared/hooks/index.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import {
  COMMAND_COSTS, EMPTY_DOMAIN, TROOP_ROLES, TROOP_SIZES,
  breakUnion, canStartWar, celebrate, collectTribute, commandLeft, commandLimit, councilTroops, dailyRations, extractResources,
  feastCost, freeTroops, gatherInformation, keepOrder, mobilize, passDay, pay, rationsToStart, repairGoods, resizeTroops, restoreCommand, roleLimit,
} from '../../../rules/domain.ts'
import type { Command, DomainOutcome, DomainState, TroopSize } from '../../../rules/domain.ts'
import { DIFFICULTIES } from '../../../rules/investigation.ts'
import { useRecords } from './records.ts'
import { Section } from './Sheet.tsx'
import styles from './Sheet.module.css'
import board from './CommandBoard.module.css'

interface Entry {
  id: string
  text: string
}

interface SavedDomain {
  state: DomainState
  entries: Entry[]
}

interface NumberFieldProps {
  label: string
  value: number
  max?: number
  hint?: string
  onChange: (value: number) => void
}

const MAX_ENTRIES = 30

function NumberField({ label, value, max, hint, onChange }: NumberFieldProps) {
  return (
    <label>
      <span className="input-label">{label}</span>
      <input
        className="input"
        type="number"
        min="0"
        max={max}
        value={value}
        onChange={event => onChange(Math.min(max ?? Infinity, Math.max(0, Math.floor(Number(event.target.value)) || 0)))}
      />
      {hint && <small>{hint}</small>}
    </label>
  )
}

export default function CommandBoard() {
  const { activeCampaign } = useCampaign() as { activeCampaign: { id: number } | null }
  const campaignId = activeCampaign?.id ?? 'coalizao'
  return <DomainBoard key={campaignId} campaignId={campaignId} />
}

function DomainBoard({ campaignId }: { campaignId: string | number }) {
  const { records } = useRecords('characters')
  const [saved, setSaved] = useLocalStorage(`vtt_domain_${campaignId}`, { state: EMPTY_DOMAIN, entries: [] }) as [SavedDomain, (next: SavedDomain) => void]
  const [distance, setDistance] = useState(10)
  const [lowestDex, setLowestDex] = useState(1)
  const [highestDex, setHighestDex] = useState(2)
  const [spyAttribute, setSpyAttribute] = useState<'int' | 'pre'>('int')
  const [difficulty, setDifficulty] = useState(12)
  const [dangerous, setDangerous] = useState(false)
  const [workers, setWorkers] = useState(0)
  const [isAway, setIsAway] = useState(false)
  const [rivalBonus, setRivalBonus] = useState(0)
  const [rivalTroops, setRivalTroops] = useState(0)

  const { state, entries } = saved
  const heroes = (records ?? []).filter(hero => hero.campaignId === campaignId)
  const leader = heroes.find(hero => String(hero.id) === state.leaderId)
  const left = commandLeft(state, leader)
  const working = Math.min(workers, state.troops)

  const update = (changes: Partial<DomainState>) => setSaved({ ...saved, state: { ...state, ...changes } })

  function record({ state: next, message }: DomainOutcome) {
    setSaved({ state: next, entries: [{ id: crypto.randomUUID(), text: message }, ...entries].slice(0, MAX_ENTRIES) })
    window.dispatchEvent(new CustomEvent('vtp:log', { detail: message }))
  }

  function order(command: Command, run: (paid: DomainState) => DomainOutcome) {
    const paid = pay(state, leader, command)
    if (paid) record(run(paid))
  }

  const orderButton = (command: Command, label: string, run: (paid: DomainState) => DomainOutcome, allowed = true) => (
    <button type="button" className="btn btn-secondary" disabled={!allowed || left < COMMAND_COSTS[command]} onClick={() => order(command, run)}>
      {label} ({COMMAND_COSTS[command]} PC)
    </button>
  )

  return (
    <div className={styles.sheet}>
      <p className={styles.lead}>Quem lidera um domínio dá ordens com Pontos de Comando: o bônus de INT somado ao bônus de CRM.</p>
      <label>
        <span className="input-label">Líder do domínio</span>
        <select className="input select" value={state.leaderId} onChange={event => update({ leaderId: event.target.value, spent: 0, exiled: false })}>
          <option value="">Escolha um herói</option>
          {heroes.map(hero => <option key={hero.id} value={hero.id}>{getEntityName(hero.name)}, nível {String(hero.level)}</option>)}
        </select>
      </label>
      {leader && (
        <>
          <div className={board.points}>
            <strong>{left}</strong>
            <span>de {commandLimit(leader)} Pontos de Comando</span>
            <button type="button" className="btn btn-ghost" onClick={() => record(restoreCommand(state, leader, 'rest'))}>Descanso bom ou crítico</button>
            <button type="button" className="btn btn-ghost" onClick={() => record(restoreCommand(state, leader, 'heroic'))}>Feito heroico</button>
          </div>
          {(state.coup || state.exiled || state.weakDays !== null || state.effects.length > 0) && (
            <p role="status">
              {[
                state.coup && 'Golpe de Estado em curso',
                state.exiled && 'Líder sem domínio',
                state.weakDays !== null && 'Tropa com Fraqueza',
                ...state.effects.map(effect => `${effect.name} (${effect.days} d)`),
              ].filter(Boolean).join(', ')}
            </p>
          )}
          {state.exiled && <button type="button" className="btn btn-secondary" onClick={() => update({ exiled: false, spent: 0 })}>Conquistou um novo domínio</button>}

          <Section title="Tropas e suprimentos" open>
            <div className={board.fields}>
              <NumberField label="Total de soldados" value={state.troops} onChange={troops => update(resizeTroops(state, troops))} />
              <label>
                <span className="input-label">Porte</span>
                <select className="input select" value={state.size} onChange={event => update({ size: event.target.value as TroopSize })}>
                  {TROOP_SIZES.map(size => <option key={size.id} value={size.id}>{size.label}</option>)}
                </select>
              </label>
              <NumberField label="Rações" value={state.rations} onChange={rations => update({ rations })} />
              <NumberField label="Ouris" value={state.ouris} onChange={ouris => update({ ouris })} />
            </div>
            <div className={board.fields}>
              {TROOP_ROLES.map(role => (
                <NumberField
                  key={role.id}
                  label={role.label}
                  value={state.roles[role.id]}
                  max={roleLimit(state, role.id)}
                  hint={role.id === 'combat' ? 'Até 60% da tropa' : undefined}
                  onChange={amount => update({ roles: { ...state.roles, [role.id]: amount } })}
                />
              ))}
            </div>
            <p>{freeTroops(state)} livres. A tropa ativa come {dailyRations(state)} rações por dia.</p>
          </Section>

          <Section title="Guerra e passagem dos dias" open>
            {state.atWar ? (
              <button type="button" className="btn btn-secondary" onClick={() => record({ state: { ...state, atWar: false }, message: 'A guerra acabou.' })}>Encerrar guerra</button>
            ) : (
              <div className={board.fields}>
                <NumberField label="Duração estimada, em dias" value={state.warDays} onChange={warDays => update({ warDays })} hint={`Exige ${rationsToStart(state)} rações para começar`} />
                <button type="button" className="btn btn-secondary" disabled={!canStartWar(state) || state.warDays === 0} onClick={() => record({ state: { ...state, atWar: true }, message: `A guerra começou, com duração estimada de ${state.warDays} dias.` })}>Iniciar guerra</button>
              </div>
            )}
            <div className={board.actions}>
              <label className={board.check}><input type="checkbox" checked={isAway} onChange={event => setIsAway(event.target.checked)} /> O líder está fora do domínio</label>
              <button type="button" className="btn btn-primary" onClick={() => record(passDay(state, leader, isAway))}>Passar um dia</button>
            </div>
          </Section>

          <Section title="Mobilização de Guerra">
            <div className={board.fields}>
              <NumberField label="Distância, em km" value={distance} onChange={setDistance} />
              <NumberField label="Menor bônus de DEX" value={lowestDex} onChange={setLowestDex} />
              <NumberField label="Maior bônus de DEX" value={highestDex} onChange={setHighestDex} />
            </div>
            {orderButton('mobilization', 'Mobilizar', paid => mobilize(paid, distance, lowestDex, highestDex), state.troops > 0)}
          </Section>

          <Section title="Rede de Informação">
            <p>Vão os {state.roles.information} soldados separados para informação. Cada 10 dão +1 no teste.</p>
            <div className={board.fields}>
              <label>
                <span className="input-label">Teste</span>
                <select className="input select" value={spyAttribute} onChange={event => setSpyAttribute(event.target.value as 'int' | 'pre')}>
                  <option value="int">INT</option>
                  <option value="pre">PRE</option>
                </select>
              </label>
              <label>
                <span className="input-label">Dificuldade</span>
                <select className="input select" value={difficulty} onChange={event => setDifficulty(Number(event.target.value))}>
                  {DIFFICULTIES.map(option => <option key={option.minimum} value={option.minimum}>{option.minimum}, {option.label.toLowerCase()}</option>)}
                </select>
              </label>
              <label className={board.check}><input type="checkbox" checked={dangerous} onChange={event => setDangerous(event.target.checked)} /> Missão perigosa</label>
            </div>
            {orderButton('information', 'Resolver espionagem', paid => gatherInformation(paid, leader, spyAttribute, difficulty, dangerous), state.roles.information > 0)}
          </Section>

          <Section title="Tributo Energético">
            <p>Consome 10% da tropa e dá 2d4 temporários ao líder. O Mestre soma na ficha.</p>
            <div className={board.actions}>
              {orderButton('tribute', 'Tributo em ENR', paid => collectTribute(paid, 'ENR'), state.troops > 0)}
              {orderButton('tribute', 'Tributo em FRC', paid => collectTribute(paid, 'FRC'), state.troops > 0)}
            </div>
          </Section>

          <Section title="Ordem e celebração">
            <p>O banquete gasta {feastCost(state)} rações{state.celebrated ? '. O próximo teste já tem Vantagem' : ' e dá Vantagem no próximo teste de estabilidade ou ordem'}.</p>
            <div className={board.actions}>
              {orderButton('order', 'Manter a ordem', paid => keepOrder(paid, leader))}
              {orderButton('celebration', 'Celebrar', celebrate, state.troops > 0 && state.rations >= feastCost(state))}
            </div>
          </Section>

          <Section title="Esforço de Produção">
            <NumberField label="Soldados no trabalho" value={working} max={state.troops} onChange={setWorkers} />
            <div className={board.actions}>
              {orderButton('production', 'Manutenção', paid => repairGoods(paid, working), working > 1)}
              {orderButton('production', 'Extração', paid => extractResources(paid, leader, working), working > 0)}
            </div>
          </Section>

          <Section title="Coalizão">
            <ul className={styles.lines}>
              <li><strong>Conselho</strong><span>2 representantes ou mais de cada grupo, nunca os próprios Comandantes</span></li>
              <li><strong>Comando parcial</strong><span>cada conselheiro comanda até {councilTroops(state)} soldados, 5% da tropa</span></li>
              <li><strong>União permanente</strong><span>só um Comandante fica, e o outro perde os Pontos de Comando</span></li>
            </ul>
            <div className={board.fields}>
              <NumberField label="Bônus do rival, INT ou CRM" value={rivalBonus} onChange={setRivalBonus} />
              <NumberField label="Tropa do rival" value={rivalTroops} onChange={setRivalTroops} />
            </div>
            <button type="button" className="btn btn-danger" onClick={() => record(breakUnion(state, leader, rivalBonus, rivalTroops))}>Declarar dissidência</button>
          </Section>
        </>
      )}
      {entries.length > 0 && (
        <Section title="Acontecimentos" open>
          <ol className={board.entries}>
            {entries.map(entry => <li key={entry.id}>{entry.text}</li>)}
          </ol>
        </Section>
      )}
    </div>
  )
}
