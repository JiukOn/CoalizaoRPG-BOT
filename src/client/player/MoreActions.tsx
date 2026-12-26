import type { ReactNode } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import { Glyph } from '@shared/icons/index.jsx'
import { findCatalogItem, getConsumables } from '@shared/utils/consumables.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getTendencyName, toTendencyList } from '@shared/utils/tendencies.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { ATTRIBUTES, getAttributeBonus } from '../../rules/attributes.ts'
import type { Attribute } from '../../rules/attributes.ts'
import { getCatchphrase, hasSpoken } from '../../rules/catchphrase.ts'
import { findLauncher, getLoaded, listProjectiles } from '../../rules/projectiles.ts'
import { STEALTH_MODES } from '../../rules/stealth.ts'
import type { RollMode, TestInput } from './ActionBar.tsx'
import InvestigationTray from './InvestigationTray.tsx'
import { ITEMS_BY_ID } from './items.ts'
import type { BagEntry, TableEntity } from './session.ts'

interface Props {
  entity: TableEntity
  mode: RollMode
  tendency: string | null
  onMode: (mode: RollMode) => void
  onTendency: (id: string | null) => void
  onTest: (action: TestInput) => void
  onRoll: (action: PlayerActionInput) => void
  onAction: (action: PlayerActionInput) => void
  onClose: () => void
  onOpenCombat: () => void
  onOpenHotbar: () => void
}

const MODES: [RollMode, string][] = [['normal', 'Normal'], ['advantage', 'Vantagem'], ['disadvantage', 'Desvantagem']]

const signed = (value: number) => (value >= 0 ? `+${value}` : String(value))

function Group({ title, children }: { title: string, children: ReactNode }) {
  return (
    <>
      <h2 style={{ fontSize: '1.3rem' }}>{title}</h2>
      {children}
    </>
  )
}

function getStealthTitle({ stealth }: TableEntity) {
  if (!stealth?.active) return 'Furtividade'
  const label = stealth.level === 'partial' ? 'Parcialmente oculto' : 'Oculto'
  return `${label} (${stealth.score})${stealth.needsRetest ? ', role de novo' : ''}`
}

export default function MoreActions({ entity, mode, tendency, onMode, onTendency, onTest, onRoll, onAction, onClose, onOpenCombat, onOpenHotbar }: Props) {
  const { stealth } = entity
  const tendencies: string[] = toTendencyList(entity.tendencies)
  const consumables = getConsumables(entity.inventory) as BagEntry[]
  const projectiles = listProjectiles(entity, ITEMS_BY_ID)
  const loaded = getLoaded(entity) ?? (findLauncher(entity, ITEMS_BY_ID) ? projectiles[0] : null)

  const phrase = getCatchphrase(entity)
  const say = (attribute?: Attribute) => rollAndClose({ kind: 'catchphrase', attribute })

  const rollAndClose = (action: PlayerActionInput) => {
    onRoll(action)
    onClose()
  }

  return (
    <>
      <div className="segmented" role="group" aria-label="Modo da rolagem">
        {MODES.map(([id, label]) => <button key={id} type="button" className={mode === id ? 'is-on' : ''} aria-pressed={mode === id} onClick={() => onMode(id)}>{label}</button>)}
      </div>
      <div className="segmented" role="group" aria-label="Testes de atributo">
        {ATTRIBUTES.map(({ key, name, abbr }) => (
          <button key={key} type="button" title={`Testar ${name}`} onClick={() => { onTest({ kind: 'attribute', attribute: key }); onClose() }}>{abbr} {signed(getAttributeBonus(entity, key))}</button>
        ))}
      </div>
      <div className="tray-grid">
        <button type="button" className="rail-choice" onClick={() => onRoll({ kind: 'move' })}><Glyph name="passos" /> Mover (1d4)</button>
        <button type="button" className="rail-choice" onClick={() => rollAndClose({ kind: 'travel' })}><Glyph name="mapa" /> <span>Viajar (1d4)<small>Quilômetros no dia</small></span></button>
        <button type="button" className="rail-choice" onClick={() => onRoll({ kind: 'roll', sides: 4, mode })}><Glyph name="d4" /> Rolar 1d4</button>
        <button type="button" className="rail-choice" onClick={onOpenCombat}><Glyph name="alvo" /> <span>Ataque completo<small>O VTT rola a defesa</small></span></button>
        <button type="button" className="rail-choice" onClick={onOpenHotbar}><Glyph name="comando" /> Atalhos (1 a 9)</button>
      </div>
      {phrase && (
        <Group title="Frase de efeito">
          <p>“{phrase.text}” Dá +{phrase.value} nos testes por 2 turnos. {hasSpoken(entity) ? 'Você já falou neste combate: para repetir, precisa passar de 16 no 1d20.' : 'Vale no seu turno, uma vez por combate, e não gasta a ação.'}</p>
          {phrase.attribute
            ? <button type="button" className="rail-choice" onClick={() => say()}><Glyph name="estrela" /> <span>Falar a frase<small>+{phrase.value} {phrase.attribute.toUpperCase()}</small></span></button>
            : (
              <div className="segmented" role="group" aria-label="Atributo da frase de efeito">
                {ATTRIBUTES.map(({ key, abbr, name }) => <button key={key} type="button" title={`Falar com +${phrase.value} em ${name}`} onClick={() => say(key)}>{abbr}</button>)}
              </div>
            )}
        </Group>
      )}
      {tendencies.length > 0 && (
        <Group title="Tendências">
          <p>Se o teste combina com uma delas, marque antes de rolar para ter Vantagem.</p>
          <div className="segmented" role="group" aria-label="Tendência do próximo teste">
            {tendencies.map(id => <button key={id} type="button" className={tendency === id ? 'is-on' : ''} aria-pressed={tendency === id} onClick={() => onTendency(tendency === id ? null : id)}>{getTendencyName(id)}</button>)}
          </div>
        </Group>
      )}
      <Group title="Investigar">
        <InvestigationTray onInvestigate={(id, attribute) => onTest({ kind: 'investigate', id, attribute })} />
      </Group>
      {projectiles.length > 0 && (
        <Group title="Projétil">
          <div className="tray-grid">
            {projectiles.map(({ id, name, damage, quantity }) => (
              <button key={id} type="button" className={`rail-choice ${loaded?.id === id ? 'is-on' : ''}`} aria-pressed={loaded?.id === id} onClick={() => onAction({ kind: 'projectile', itemId: entity.projectile?.id === id ? null : id })}>
                <Glyph name="distancia" /> <span>{name}<small>{damage}, {quantity} na mochila</small></span>
              </button>
            ))}
          </div>
        </Group>
      )}
      <Group title={getStealthTitle(entity)}>
        <div className="tray-grid">
          {STEALTH_MODES.map(({ id, label, hint, attribute }) => (
            <button key={id} type="button" className={`rail-choice ${stealth?.active && stealth.mode === id ? 'is-on' : ''}`} title={hint} onClick={() => onTest({ kind: 'stealth', id })}>
              <Glyph name="fantasma" /> <span>{label}<small>1d20 + {attribute.toUpperCase()}</small></span>
            </button>
          ))}
          {stealth?.active && <button type="button" className="rail-choice" onClick={() => onAction({ kind: 'reveal' })}><Glyph name="fechar" /> Sair da furtividade</button>}
        </div>
      </Group>
      <Group title="Usar um item">
        <div className="tray-grid">
          {consumables.length === 0 && <p>Você não tem consumíveis na mochila.</p>}
          {consumables.map(item => (
            <button key={item.id} type="button" className="rail-choice" title={getEntityName(findCatalogItem(item, BASE_ITEMS)?.description)} onClick={() => rollAndClose({ kind: 'item', itemId: item.id })}>
              <Glyph name="mochila" /> <span>{item.name}<small>{item.quantity ?? 1} na mochila</small></span>
            </button>
          ))}
        </div>
      </Group>
    </>
  )
}
