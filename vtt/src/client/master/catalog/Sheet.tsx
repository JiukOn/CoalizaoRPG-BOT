import { ANOTACOES } from '@coalizao/compartilhado/ficha.ts'
import type { ReactNode } from 'react'
import { BASE_AURAS, AURA_RULES } from '@data/auras/index.ts'
import { BASE_ITEMS } from '@data/items/index.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import { ABILITY_GROUPS, listAbilities } from '../../../content/abilities.ts'
import { getPersonalityName, getSpeciesName } from '../../../content/names.ts'
import { getI18nText } from '../../../rules/text.ts'
import { getMoney, setMoney } from '../../../rules/money.ts'
import { toInventoryList } from '../../../rules/items.ts'
import { ATTRIBUTE_KEYS, getBonus, getFinalAttribute, getMaxHp } from '../../../rules/attributes.ts'
import { getCatchphrase } from '../../../rules/catchphrase.ts'
import { getEntityKind } from '../../../rules/entity.ts'
import { EQUIPMENT_SLOTS, normalizeEquipment, resolveItem } from '../../../rules/equipment.ts'
import type { Equipment, Item } from '../../../rules/equipment.ts'
import { calculateLevelProgress } from '../../../rules/level.ts'
import { getDietName, getElementName, getPlaceName, getSizeName, humanize } from './labels.ts'
import type { CatalogRecord } from './records.ts'
import styles from './Sheet.module.css'

type Changes = Record<string, unknown>

interface NamedRecord {
  id?: string
  name?: unknown
  description?: unknown
  effect?: unknown
}

interface Drop {
  item?: string
  chance?: string
  amount?: number
}

const ITEMS = new Map((BASE_ITEMS as (Item & { id: string })[]).map(item => [item.id, item]))

const POINTS = [
  { key: 'stylePoint', label: 'Ponto de Estilo', hint: 'Por interpretar bem. Dá Vantagem a um alvo próximo e se perde no fim do arco.' },
  { key: 'creativityPoint', label: 'Ponto de Criatividade', hint: 'Por resolver algo de forma criativa. Dá Desvantagem ao alvo e se perde no fim da próxima batalha.' },
]

export function Section({ title, open = false, children }: { title: string, open?: boolean, children: ReactNode }) {
  return (
    <details className={styles.section} open={open}>
      <summary>{title}<Glyph name="abaixo" size={14} /></summary>
      <div>{children}</div>
    </details>
  )
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  const filled = items.filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== false)
  if (filled.length === 0) return null
  return (
    <dl className={styles.facts}>
      {filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  )
}

export function Lead({ text }: { text: unknown }) {
  const content = getI18nText(text)
  return content ? <p className={styles.lead}>{content}</p> : null
}

export function Tile({ icon, color, size }: { icon: string, color?: string, size: number }) {
  return (
    <span className={styles.tile} style={{ width: size, height: size }}>
      <Glyph name={icon} size={Math.round(size * 0.6)} color={color} />
    </span>
  )
}

function getItemName(value: unknown): string {
  const item = resolveItem(value as Item | string | null, ITEMS)
  if (!item) return ''
  const name = getI18nText(item.name)
  return name === item.id ? humanize(name) : name
}

function getInventory(inventory: unknown): string[] {
  return (toInventoryList(inventory, ITEMS) as (NamedRecord & { quantity?: number })[]).map(entry => {
    const name = humanize(entry.name)
    return Number(entry.quantity) > 1 ? `${name} (${entry.quantity})` : name
  })
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

export default function Sheet({ entity, onUpdate }: { entity: CatalogRecord, onUpdate?: (changes: Changes) => void }) {
  const kind = getEntityKind(entity)
  const isHero = kind === 'hero'
  const abilities = listAbilities(entity.abilities) as (NamedRecord & { group: keyof typeof ABILITY_GROUPS })[]
  const worn = normalizeEquipment(entity.equipment as Equipment)
  const equipment = EQUIPMENT_SLOTS.filter(slot => worn[slot.key])
  const inventory = getInventory(entity.inventory)
  const drops = Object.values((entity.drops ?? {}) as Record<string, Drop>).filter(drop => drop?.item)
  const aura = (BASE_AURAS as NamedRecord[]).find(option => option.id === (entity.aura || entity.auraId) || option.name === entity.aura)
  const progress = calculateLevelProgress(entity.xp as number, entity.level as number)
  const maxHp = getMaxHp(entity)
  const benefit = getI18nText(entity.possibleBenefit)
  const harm = getI18nText(entity.possibleHarm)
  const catchphrase = getCatchphrase(entity)
  const notes = (entity.sheetNotes ?? {}) as Record<string, string | undefined>

  return (
    <div className={styles.sheet}>
      {catchphrase && <p className={styles.quote}>{catchphrase.text} (+{catchphrase.value} {catchphrase.attribute?.toUpperCase() ?? 'à escolha'})</p>}
      <Lead text={entity.description} />

      <dl className={styles.attributes}>
        {ATTRIBUTE_KEYS.map(key => {
          const value = getFinalAttribute(entity, key)
          return (
            <div key={key}>
              <dt>{key.toUpperCase()}</dt>
              <dd>{formatNumber(value)}</dd>
              <dd aria-label="Bônus">+{getBonus(value)}</dd>
            </div>
          )
        })}
      </dl>

      <Facts
        items={[
          ['Vida', maxHp > 0 && `${(entity.hp as number | undefined) ?? maxHp} de ${maxHp}`],
          ['Experiência', isHero && `${progress.xp}${progress.nextLevelXp ? ` de ${progress.nextLevelXp}` : ''}`],
          ['Espécie', kind !== 'creature' && [entity.species, entity.species2].map(value => getSpeciesName(value)).filter(Boolean).join(' e ')],
          ['Idade', Number(entity.age) > 0 && `${entity.age} anos`],
          ['Personalidade', humanize(getPersonalityName(entity.personality))],
          ['Lugar', kind === 'npc' && getPlaceName(entity.location)],
          ['Elemento', getElementName(entity.element)],
          ['Tamanho', getSizeName(entity.size)],
          ['Núcleo', getSizeName(entity.coreSize)],
          ['Dieta', getDietName(entity.diet)],
          ...Object.entries(ANOTACOES).map(([key, label]): [string, string | undefined] => [label, notes[key]]),
          ['Ouris', !(isHero && onUpdate) && getMoney(entity) > 0 && formatNumber(getMoney(entity))],
        ]}
      />

      {isHero && onUpdate && (
        <fieldset className={styles.points}>
          {POINTS.map(point => (
            <label key={point.key} title={point.hint}>
              <input
                type="checkbox"
                checked={Boolean(entity[point.key])}
                onChange={event => onUpdate({ [point.key]: event.target.checked })}
              />
              {point.label}
            </label>
          ))}
        </fieldset>
      )}

      {isHero && onUpdate && (
        <label>
          <span className="input-label">Ouris</span>
          <input className="input" type="number" min={0} value={getMoney(entity)} onChange={event => onUpdate(setMoney(Math.max(0, Math.floor(Number(event.target.value) || 0))))} />
        </label>
      )}

      {(benefit || harm) && (
        <div className={styles.outcomes}>
          {benefit && <div><h3 className={styles.good}>O que pode trazer de bom</h3><p>{benefit}</p></div>}
          {harm && <div><h3 className={styles.bad}>O que pode dar errado</h3><p>{harm}</p></div>}
        </div>
      )}

      <div>
        {abilities.length > 0 && (
          <Section title="Habilidades" open>
            <ul className={styles.skills}>
              {abilities.map(ability => (
                <li key={ability.id}>
                  <strong>{getI18nText(ability.name)}</strong>
                  <small>{ABILITY_GROUPS[ability.group]?.label}</small>
                  <p>{getI18nText(ability.description)}</p>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {equipment.length > 0 && (
          <Section title="Equipamento" open={isHero}>
            <ul className={styles.lines}>
              {equipment.map(slot => <li key={slot.key}><strong>{getItemName(worn[slot.key])}</strong><span>{slot.label}</span></li>)}
            </ul>
          </Section>
        )}
        {inventory.length > 0 && (
          <Section title="Mochila">
            <ul className={styles.lines}>{inventory.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
          </Section>
        )}
        {drops.length > 0 && (
          <Section title="O que deixa ao cair" open>
            <ul className={styles.lines}>
              {drops.map(drop => (
                <li key={drop.item}>
                  <strong>{getItemName(drop.item)}{Number(drop.amount) > 1 && ` (${drop.amount})`}</strong>
                  <span>{drop.chance && `Chance de ${drop.chance}`}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {aura && (
          <Section title={`Aura: ${getI18nText(aura.name)}`}>
            <p>{getI18nText(aura.description)}</p>
            <p>{getI18nText(aura.effect)}</p>
            <p>Alcance de {6 + (Number(entity.level) || 1)} m. Duração: {AURA_RULES.duration}</p>
          </Section>
        )}
        {getI18nText(entity.appearance) && <Section title="Aparência"><Lead text={entity.appearance} /></Section>}
        {getI18nText(entity.notes) && <Section title="Notas do Mestre"><Lead text={entity.notes} /></Section>}
        {getI18nText(entity.history) && <Section title="História"><Lead text={entity.history} /></Section>}
      </div>
    </div>
  )
}
