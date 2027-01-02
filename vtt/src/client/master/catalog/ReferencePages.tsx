import { BASE_MODIFICATIONS } from '@data/modifications/index.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import { ABILITY_GROUPS, formatRequirements, getAbilityClassName } from '../../../content/abilities.ts'
import { getAbilityGroup } from '../../../rules/skills.ts'
import { getNpcRole } from '../../../rules/npcRole.ts'
import { getEntityName, getI18nText } from '../../../rules/text.ts'
import { getItemGroup } from '../../../rules/items.ts'
import CommandBoard from './CommandBoard.tsx'
import Catalog from './Catalog.tsx'
import type { Grouping } from './Catalog.tsx'
import type { CatalogPageProps } from './BeingPages.tsx'
import { getPlaceName, humanize, joinText, toKey } from './labels.ts'
import { useRecords } from './records.ts'
import type { CatalogRecord } from './records.ts'
import { Facts, Lead, Section, Tile } from './Sheet.tsx'
import styles from './Sheet.module.css'

interface Modification {
  id: string
  name: unknown
  description?: unknown
}

const MODIFICATIONS = new Map((BASE_MODIFICATIONS as Modification[]).map(modification => [modification.id, modification]))

const ABILITY_GLYPHS: Record<string, string> = {
  active: 'magia', passive: 'olho', legacy: 'pergaminho', myth: 'estrela', single_use: 'feito', descent: 'sangue',
}

const ITEM_GLYPHS: Record<string, string> = {
  arma: 'corpo', escudo: 'ficha', vestimenta: 'traje', projetil: 'distancia', consumivel: 'frasco', veneno: 'caveira',
  ferramenta: 'ajustes', material: 'caixa', magico: 'magia', diverso: 'mochila',
}

const RARITY_COLORS: Record<string, string | undefined> = {
  especial: 'var(--color-warning)', sentimental: 'var(--color-success)', mito: 'var(--color-danger)',
}

const PLACE_GLYPHS: Record<string, string> = { Civilização: 'castelo', Ecossistema: 'madeira', Especial: 'estrela' }

const ABILITY_GROUPINGS: Grouping[] = [
  {
    id: 'tipo',
    label: 'Por tipo',
    getGroup: record => getAbilityLabel(record),
    order: ['active', 'passive', 'legacy', 'myth', 'single_use', 'descent'].map(key => ABILITY_GROUPS[key]?.label ?? key),
  },
  { id: 'classe', label: 'Por classe', getGroup: record => getAbilityClassName(record) || 'Sem classe' },
]

const ITEM_GROUPINGS: Grouping[] = [
  { id: 'tipo', label: 'Por tipo', getGroup: record => getItemType(record) },
  {
    id: 'raridade',
    label: 'Por raridade',
    getGroup: record => humanize(record.rarity) || 'Comum',
    order: ['Mito', 'Especial', 'Sentimental', 'Comum'],
  },
]

const PLACE_GROUPINGS: Grouping[] = [
  { id: 'tipo', label: 'Por tipo', getGroup: record => getI18nText(record.type) || 'Outros lugares' },
]

function getAbilityLabel(record: CatalogRecord): string {
  const group = getAbilityGroup(record)
  return ABILITY_GROUPS[group]?.label ?? humanize(group)
}

function getItemType(record: CatalogRecord): string {
  return getI18nText(record.type).replace(' - ', ': ').replace(/(Mãos \/ )?Acessório das Mãos/, 'Mãos') || 'Item diverso'
}

function getBonuses(record: CatalogRecord): string {
  return Object.entries((record.stats ?? record.bonuses ?? {}) as Record<string, number>)
    .filter(([, value]) => value)
    .map(([key, value]) => `${value > 0 ? '+' : ''}${value} ${key.toUpperCase()}`)
    .join(', ')
}

function formatTurns(value: unknown): string {
  const turns = Number(value)
  if (!turns) return ''
  return turns === 1 ? '1 turno' : `${turns} turnos`
}

function DeleteAction({ record, onDelete }: { record: CatalogRecord, onDelete: CatalogPageProps['onDelete'] }) {
  return (
    <button type="button" className="btn btn-ghost" onClick={() => onDelete(record)}>
      <Glyph name="lixeira" size={16} /> Excluir
    </button>
  )
}

export function AbilitiesPage({ onContextMenu, onDelete }: CatalogPageProps) {
  const { records } = useRecords('abilities')
  return (
    <Catalog
      id="habilidades"
      noun={['habilidade', 'habilidades']}
      records={records}
      groupings={ABILITY_GROUPINGS}
      startClosed
      emptyText="Nenhuma habilidade cadastrada."
      getSummary={record => joinText(getAbilityClassName(record) || getAbilityLabel(record), record.cost && `custa ${getI18nText(record.cost)}`)}
      getSearchText={record => [getAbilityClassName(record), getAbilityLabel(record)]}
      renderMark={(record, size) => <Tile icon={ABILITY_GLYPHS[getAbilityGroup(record)] ?? 'magia'} size={size} />}
      renderActions={record => <DeleteAction record={record} onDelete={onDelete} />}
      renderDetail={record => (
        <div className={styles.sheet}>
          <Lead text={record.description} />
          <Facts
            items={[
              ['Uso', record.category === 'passive' ? 'Passiva, vale o tempo todo' : 'Ativa'],
              ['Custo', getI18nText(record.cost)],
              ['Duração', formatTurns(record.turns_duration)],
              ['Espera para usar de novo', formatTurns(record.turns_cooldown)],
              ['Requisitos', formatRequirements(record)],
              ['Classe', getAbilityClassName(record)],
            ]}
          />
        </div>
      )}
      onContextMenu={onContextMenu}
    />
  )
}

export function ItemsPage({ onContextMenu, onDelete }: CatalogPageProps) {
  const { records } = useRecords('items')
  return (
    <Catalog
      id="itens"
      noun={['item', 'itens']}
      records={records}
      groupings={ITEM_GROUPINGS}
      startClosed
      emptyText="Nenhum item cadastrado."
      getSummary={record => joinText(getItemType(record), record.damage || getBonuses(record))}
      getSearchText={record => [getItemType(record), record.rarity]}
      renderMark={(record, size) => (
        <Tile icon={ITEM_GLYPHS[getItemGroup(record)] ?? 'mochila'} color={RARITY_COLORS[String(record.rarity)]} size={size} />
      )}
      renderActions={record => <DeleteAction record={record} onDelete={onDelete} />}
      renderDetail={record => {
        const modifications = ((record.modifications ?? []) as string[]).map(id => MODIFICATIONS.get(id) ?? { id, name: humanize(id) })
        return (
          <div className={styles.sheet}>
            <Lead text={record.description} />
            <Facts
              items={[
                ['Dano', getI18nText(record.damage)],
                ['Defesa', getI18nText(record.defense)],
                ['Alcance', getI18nText(record.range)],
                ['Bônus', getBonuses(record)],
                ['Durabilidade', Number(record.dpMax) > 0 && `${record.dp ?? record.dpMax} de ${record.dpMax}`],
                ['Raridade', humanize(record.rarity)],
                ['Preço', Number(record.price) > 0 && `${record.price} ouris`],
                ['Peso', Number(record.weight) > 0 && String(record.weight)],
              ]}
            />
            {modifications.length > 0 && (
              <Section title="Modificações" open>
                <ul className={styles.skills}>
                  {modifications.map(modification => (
                    <li key={modification.id}>
                      <strong>{getI18nText(modification.name)}</strong>
                      <p>{getI18nText((modification as Modification).description)}</p>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )
      }}
      onContextMenu={onContextMenu}
    />
  )
}

export function PlacesPage() {
  const { records } = useRecords('domains')
  const { records: npcs } = useRecords('npcs')

  function getResidents(place: CatalogRecord): CatalogRecord[] {
    const name = toKey(place.name)
    return (npcs ?? []).filter(npc => npc.location === place.id || toKey(getPlaceName(npc.location)) === name)
  }

  return (
    <Catalog
      id="lugares"
      noun={['lugar', 'lugares']}
      records={records}
      groupings={PLACE_GROUPINGS}
      sidePages={[{ id: 'comando', label: 'Pontos de Comando', icon: 'coroa', content: <CommandBoard /> }]}
      emptyText="Nenhum lugar cadastrado."
      getSummary={record => getI18nText(record.description) || getI18nText(record.type)}
      getSubtitle={record => getI18nText(record.type)}
      renderMark={(record, size) => <Tile icon={PLACE_GLYPHS[getI18nText(record.type)] ?? 'marcador'} size={size} />}
      renderDetail={record => {
        const residents = getResidents(record)
        return (
          <div className={styles.sheet}>
            <Lead text={record.description} />
            {residents.length > 0 && (
              <Section title="Quem está por aqui" open>
                <ul className={styles.lines}>
                  {residents.map(npc => (
                    <li key={npc.id}><strong>{getEntityName(npc.name)}</strong><span>{joinText(getNpcRole(npc.type), `Nível ${npc.level ?? 1}`)}</span></li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )
      }}
    />
  )
}
