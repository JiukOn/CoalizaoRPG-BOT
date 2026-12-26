import {
  ANOTACOES,
  campoDaHabilidade,
  campoDoItem,
  chaveDaAura,
  chaveDaClasse,
  chaveDe,
  escreverItem,
  lerItem,
  MAX_HISTORIA,
  mesmoValor,
  separarLista,
  SIGLAS,
  type Campos,
  type EspacoDoCorpo,
  type Mudanca,
  type Valor,
} from '@coalizao/compartilhado/ficha.ts'
import { BASE_AURAS } from '@data/auras/index.ts'
import { CLASS_DATA } from '@data/classes/index.ts'
import { BASE_PERSONALITIES } from '@data/personalities/index.ts'
import { BASE_ABILITIES } from '@data/skills/index.ts'
import { BASE_SPECIES } from '@data/species/index.ts'
import { listAbilities } from '../../../content/abilities.ts'
import { getClassName, getPersonalityName, getSpeciesName } from '../../../content/names.ts'
import { getTendencyName, TENDENCY_OPTIONS, toTendencyList } from '../../../content/tendencies.ts'
import type { Attribute } from '../../../rules/attributes.ts'
import { getCatchphrase } from '../../../rules/catchphrase.ts'
import { normalizeEquipment, resolveItem, type BagItem, type Equipment, type EquipmentSlot, type Item } from '../../../rules/equipment.ts'
import { toInventoryItem, toInventoryList } from '../../../rules/items.ts'
import { getXpToNextLevel } from '../../../rules/level.ts'
import { getMoney, setMoney } from '../../../rules/money.ts'
import { getAbilityGroup } from '../../../rules/skills.ts'
import { getI18nText, readableId } from '../../../rules/text.ts'
import { addAbility, removeAbility } from '../beings/draft.ts'

export type SheetHero = Record<string, unknown>
export type Items = ReadonlyMap<string, Item>
export type Refusal = { campo: string, valor: Valor }

const SLOTS: Record<EspacoDoCorpo, EquipmentSlot> = {
  cabeca: 'Head',
  rosto: 'Face',
  pescoco: 'Neck',
  corpo: 'Chest',
  maoDireita: 'Right Hand',
  maoEsquerda: 'Left Hand',
  acessorioMaos: 'Hand Accessories',
  perna: 'Legs',
  pe: 'Feet',
}
const COLUMNS: Record<string, string> = { multiplo: 'multipliers', base: 'attributes', ajuste: 'tempModifiers' }

type Named = { id: string, name?: unknown }
const finder = (records: Named[], toKey = chaveDe) => {
  const ids = new Map(records.map(({ id, name }) => [toKey(getI18nText(name)), id]))
  return (text: string) => ids.get(toKey(text))
}

const findClass = finder(CLASS_DATA, chaveDaClasse)
const findAura = finder(BASE_AURAS, chaveDaAura)
const findPersonality = finder(BASE_PERSONALITIES)
const findSpecies = finder(BASE_SPECIES)
const findTendency = (text: string) => toTendencyList([text]).find(id => TENDENCY_OPTIONS.some(option => option.id === id))
const findAbility = finder(BASE_ABILITIES)
const ABILITIES = new Map(BASE_ABILITIES.map(ability => [ability.id, ability]))
const AURA_NAMES = new Map(BASE_AURAS.map(({ id, name }) => [id, getI18nText(name)]))

const oneLine = (value: unknown) => getI18nText(value).replace(/\s+/g, ' ').trim()
const numberAt = (group: unknown, key: string, fallback: number) => Number((group as Record<string, unknown> | undefined)?.[key] ?? fallback) || 0
const nameOfItem = (value: Item | string | null | undefined, items: Items) => {
  const item = resolveItem(value, items)
  const name = oneLine(item?.name)
  return item && name === item.id ? readableId(name) : name
}

const wearOf = (hero: SheetHero) => normalizeEquipment(hero.equipment as Equipment | undefined)

function listOwnAbilities(hero: SheetHero) {
  const all = listAbilities(hero.abilities).map(({ id, name, group }) => ({ id, name: getI18nText(name), group }))
  const slots = hero.abilities as { legacy?: string } | undefined
  const legacy = Array.isArray(hero.abilities) ? all.find(({ group }) => group === 'legacy') : all.find(({ id }) => id === slots?.legacy)
  return { legacy, others: all.filter(({ id }) => id !== legacy?.id) }
}

export const getHeroName = (hero: SheetHero) => [oneLine(hero.name), oneLine(hero.surname)].filter(Boolean).join(' ').slice(0, 200)

export function readHero(hero: SheetHero, items: Items): Campos {
  const fields: Campos = {
    nivel: Number(hero.level) || 1,
    xp: Math.max(0, Math.floor(Number(hero.xp) || 0)),
    dinheiro: Math.floor(getMoney(hero)),
    especie: [hero.species || hero.speciesPrimary, hero.species2 || hero.speciesSecondary].map(getSpeciesName).filter(Boolean).join('/'),
    personalidade: getPersonalityName(hero.personality),
    aura: AURA_NAMES.get(String(hero.aura)) ?? getI18nText(hero.aura),
    classe: getClassName(hero.classId),
    fraseDeEfeito: getCatchphrase(hero as Parameters<typeof getCatchphrase>[0])?.text ?? '',
    tendencias: toTendencyList(hero.tendencies).map(getTendencyName).join(', '),
  }
  if (Number(hero.age) > 0) fields.idade = Math.floor(Number(hero.age))
  const history = oneLine(hero.history || hero.backstory)
  if (history.length <= MAX_HISTORIA) fields.historia = history

  const notes = (hero.sheetNotes ?? {}) as Record<string, string | undefined>
  for (const key of Object.keys(ANOTACOES)) fields[key] = notes[key] ?? ''
  for (const attribute of SIGLAS) {
    const key = attribute.toLowerCase()
    fields[`atributo.${attribute}.multiplo`] = numberAt(hero.multipliers, key, 1)
    fields[`atributo.${attribute}.base`] = numberAt(hero.attributes, key, 0)
    fields[`atributo.${attribute}.ajuste`] = numberAt(hero.tempModifiers, key, 0)
  }

  const { legacy, others } = listOwnAbilities(hero)
  fields.legado = legacy?.name ?? ''
  for (const { name } of others) fields[campoDaHabilidade(name)] = name

  const worn = wearOf(hero)
  for (const [place, slot] of Object.entries(SLOTS)) fields[`corpo.${place}`] = nameOfItem(worn[slot], items)
  for (const item of toInventoryList(hero.inventory, items)) {
    const name = nameOfItem(item, items)
    if (!name) continue
    const field = campoDoItem(name)
    const before = fields[field]
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1))
    fields[field] = escreverItem(name, quantity + (typeof before === 'string' ? lerItem(before).quantidade : 0))
  }
  return fields
}

function changeBag(hero: SheetHero, field: string, value: Valor, items: Items): BagItem[] {
  let bag = toInventoryList(hero.inventory, items)
  const isSame = (item: BagItem) => campoDoItem(nameOfItem(item, items)) === field
  const quantityOf = (item: BagItem) => Math.max(1, Math.floor(Number(item.quantity) || 1))
  const wanted = value === null ? 0 : lerItem(String(value)).quantidade
  let missing = wanted - bag.filter(isSame).reduce((sum, item) => sum + quantityOf(item), 0)
  if (missing > 0) {
    const plain = bag.findIndex(item => isSame(item) && !item.modifications?.length && (item.dp == null || item.dp === item.dpMax))
    if (plain !== -1) return bag.with(plain, { ...bag[plain]!, quantity: quantityOf(bag[plain]!) + missing })
    const { nome } = lerItem(String(value))
    const known = [...items.values()].find(item => campoDoItem(oneLine(item.name)) === field)
    const added = known ? toInventoryItem(known) : { id: `planilha:${chaveDe(nome)}`, name: nome, type: 'misc', weight: 0 }
    return [...bag, { ...added, quantity: missing }]
  }
  const plainFirst = bag.filter(isSame).toSorted((a, b) => (a.modifications?.length ?? 0) - (b.modifications?.length ?? 0))
  for (const item of plainFirst) {
    const taken = Math.min(quantityOf(item), -missing)
    if (taken <= 0) break
    missing += taken
    const left = quantityOf(item) - taken
    bag = bag.flatMap(other => (other !== item ? [other] : left > 0 ? [{ ...item, quantity: left }] : []))
  }
  return bag
}

function changeAbility(hero: SheetHero, field: string, value: Valor): SheetHero | null {
  if (value === null) {
    const old = listOwnAbilities(hero).others.find(({ name }) => campoDaHabilidade(name) === field)
    return old ? { abilities: removeAbility(hero.abilities, old.id) } : {}
  }
  const id = findAbility(String(value))
  return id ? { abilities: addAbility(hero.abilities, id, getAbilityGroup(ABILITIES.get(id))) } : null
}

function changeLegacy(hero: SheetHero, value: string): SheetHero | null {
  const id = value ? findAbility(value) : ''
  if (id === undefined) return null
  const { legacy } = listOwnAbilities(hero)
  const rest = legacy ? removeAbility(hero.abilities, legacy.id) : hero.abilities
  if (Array.isArray(rest)) return { abilities: id ? [...rest as unknown[], id] : rest }
  return { abilities: { ...(rest as object | undefined), legacy: id } }
}

function changeEquipped(hero: SheetHero, place: string, name: string, items: Items): SheetHero | null {
  const slot = SLOTS[place as EspacoDoCorpo] as EquipmentSlot | undefined
  if (!slot) return null
  const equipment = wearOf(hero)
  if (!name) return { equipment: { ...equipment, [slot]: null } }
  const known = [...items.values()].find(item => chaveDe(oneLine(item.name)) === chaveDe(name))
  return { equipment: { ...equipment, [slot]: known ? toInventoryItem(known) : { id: `planilha:${chaveDe(name)}`, name } } }
}

function findAll(names: string[], find: (text: string) => string | undefined): string[] | null {
  const ids = names.map(find)
  return ids.every(id => id !== undefined) ? ids : null
}

function toChanges(hero: SheetHero, field: string, value: Valor, items: Items): SheetHero | null {
  const [group = '', part = '', column = ''] = field.split('.')
  const text = String(value ?? '')
  const pick = (key: string, id: string | undefined) => (!text ? { [key]: '' } : id ? { [key]: id } : null)

  if (group === 'item') return { inventory: changeBag(hero, field, value, items) }
  if (group === 'habilidade') return changeAbility(hero, field, value)
  if (group === 'corpo') return changeEquipped(hero, part, text, items)
  if (group === 'atributo') {
    const place = COLUMNS[column]
    const key = part.toLowerCase() as Attribute
    return place ? { [place]: { ...(hero[place] as object | undefined), [key]: Number(value) } } : null
  }
  if (field in ANOTACOES) return { sheetNotes: { ...(hero.sheetNotes as object | undefined), [field]: text } }

  switch (field) {
    case 'idade': return { age: Number(value) }
    case 'nivel': return { level: Number(value), xpMax: getXpToNextLevel(value) }
    case 'xp': return { xp: Number(value) }
    case 'dinheiro': return setMoney(Number(value))
    case 'personalidade': return pick('personality', findPersonality(text))
    case 'aura': return pick('aura', findAura(text))
    case 'classe': return pick('classId', findClass(text))
    case 'legado': return changeLegacy(hero, text)
    case 'historia': return { history: text }
    case 'fraseDeEfeito': {
      const phrase = getCatchphrase(hero as Parameters<typeof getCatchphrase>[0])
      return { catchphrase: text && { 'pt-br': text, 'en-us': text, attribute_id: phrase?.attribute ?? '', value: phrase?.value ?? 1 } }
    }
    case 'especie': {
      const ids = findAll(text.split('/').map(name => name.trim()).filter(Boolean), findSpecies)
      return ids && ids.length <= 2 ? { species: ids[0] ?? '', species2: ids[1] ?? '' } : null
    }
    case 'tendencias': {
      const tendencies = findAll(separarLista(text), findTendency)
      return tendencies && { tendencies }
    }
    default: return null
  }
}

export function applyToHero(hero: SheetHero, changes: Mudanca[], items: Items) {
  let next = hero
  const applied: SheetHero = {}
  const refused: Refusal[] = []
  const removalsFirst = changes.toSorted((a, b) => Number(b.para === null) - Number(a.para === null))
  for (const { campo, de, para } of removalsFirst) {
    const current = readHero(next, items)[campo] ?? null
    if (mesmoValor(campo, current, para) || !mesmoValor(campo, current, de)) continue
    const result = toChanges(next, campo, para, items)
    if (!result) refused.push({ campo, valor: para })
    else {
      Object.assign(applied, result)
      next = { ...next, ...result }
    }
  }
  return { changes: applied, refused }
}
