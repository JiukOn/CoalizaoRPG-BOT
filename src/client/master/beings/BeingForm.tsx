import { useState } from 'react'
import { BASE_ELEMENTS } from '@data/elements/index.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { mapAttributes, type AttributeValues } from '../../../rules/attributes.ts'
import { getDietName, getPlaceName, getSizeName, PLACE_OPTIONS } from '../catalog/labels.ts'
import { getTable, type CatalogRecord } from '../catalog/records.ts'
import ImageField from '../story/ImageField.tsx'
import Abilities from './Abilities.tsx'
import Attributes from './Attributes.tsx'
import { keepText, type StoredBeing } from './draft.ts'
import { CLASS_OPTIONS, PERSONALITY_OPTIONS, SPECIES_OPTIONS, toSpeciesId, type Option } from './options.ts'
import styles from './Beings.module.css'

interface Props {
  kind: 'npc' | 'creature'
  being?: StoredBeing | null
  campaignId?: string | number
  onSave: () => void
  onCancel: () => void
}

const NPC_TYPES = ['Aliado', 'Neutro', 'Hostil', 'Comerciante', 'Nobre', 'Guarda', 'Outro']
const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'colossal', 'world']
const CORES = ['pequeno', 'medio', 'grande', 'colossal']
const DIETS = ['onívoro', 'herbívoro', 'carnívoro', 'energívoro', 'minerívoro']
const ELEMENT_OPTIONS = (BASE_ELEMENTS as { id: string, name: unknown }[]).map(({ id, name }) => ({ id, name: getI18nText(name) }))
const TEXTS = ['name', 'description', 'possibleBenefit', 'possibleHarm', 'notes'] as const

const nameOptions = (ids: string[], getName: (value: unknown) => string): Option[] => ids.map(id => ({ id, name: getName(id) }))
const SIZE_OPTIONS = nameOptions(SIZES, getSizeName)
const CORE_OPTIONS = nameOptions(CORES, getSizeName)
const DIET_OPTIONS = nameOptions(DIETS, getDietName)

type Texts = Record<(typeof TEXTS)[number], string>

function toDraft(being: StoredBeing | null | undefined) {
  const attributes = being?.attributes as Partial<AttributeValues> | undefined
  const first = (value: unknown) => (Array.isArray(value) ? String(value[0] ?? '') : '')
  const sameName = (options: Option[], value: unknown, getName: (value: unknown) => string) => options.find(({ name }) => name === getName(value))?.id ?? getI18nText(value)
  return {
    ...Object.fromEntries(TEXTS.map(key => [key, getI18nText(being?.[key])])) as Texts,
    tokenImage: (being?.tokenImage as string | null | undefined) ?? null,
    level: Number(being?.level ?? 1) || 0,
    age: Number(being?.age) || 0,
    type: getI18nText(being?.type) || 'Neutro',
    location: getI18nText(being?.location),
    species: toSpeciesId(being?.species),
    classId: String(being?.classId ?? ''),
    personality: String(being?.personality || first(being?.personalities)),
    element: String(being?.element || first(being?.elements)),
    size: being?.size ? sameName(SIZE_OPTIONS, being.size, getSizeName) : '',
    coreSize: being?.coreSize || being?.core ? sameName(CORE_OPTIONS, being.coreSize || being.core, getSizeName) : '',
    diet: being?.diet ? sameName(DIET_OPTIONS, being.diet, getDietName) : '',
    attributes: mapAttributes(key => Number(being?.[key] ?? attributes?.[key]) || 0),
    abilities: (being?.abilities ?? {}) as unknown,
  }
}

type Draft = ReturnType<typeof toDraft>

function toRecord(draft: Draft, { kind, being, campaignId }: Pick<Props, 'kind' | 'being' | 'campaignId'>): StoredBeing {
  const { attributes, abilities, tokenImage, level, element, size, coreSize, diet, age, type, location, species, classId, personality } = draft
  const text = (key: keyof Texts) => keepText(being?.[key], draft[key])
  const shared = { ...being, name: text('name'), description: text('description'), tokenImage, level, abilities, isCustom: 1 }
  const values = being?.attributes ? { attributes, ...attributes } : attributes
  return kind === 'creature'
    ? { ...shared, ...values, element, size, coreSize, diet }
    : {
        ...shared, ...values, age, type, location, species, classId, personality,
        possibleBenefit: text('possibleBenefit'), possibleHarm: text('possibleHarm'), notes: text('notes'),
        campaignId: being?.campaignId ?? campaignId ?? 'coalizao',
      }
}

function Choice({ label, value, options, empty, onChange }: { label: string, value: string, options: Option[], empty: string, onChange: (value: string) => void }) {
  const isKnown = !value || options.some(({ id }) => id === value)
  return (
    <label>
      <span className="input-label">{label}</span>
      <select className="input select" value={value} onChange={event => onChange(event.target.value)}>
        <option value="">{empty}</option>
        {!isKnown && <option value={value}>{value}</option>}
        {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  )
}

export default function BeingForm({ kind, being, campaignId, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(() => toDraft(being))
  const [failed, setFailed] = useState(false)
  const change = (changes: Partial<Draft>) => setDraft(current => ({ ...current, ...changes }))
  const isNpc = kind === 'npc'
  const problem = !draft.name.trim() ? 'Falta o nome.' : !being && draft.attributes.vit < 1 ? 'Dê pelo menos 1 de Vitalidade, senão nasce sem vida.' : ''

  const save = async () => {
    const record = toRecord(draft, { kind, being, campaignId })
    const table = getTable(isNpc ? 'npcs' : 'creatures')
    try {
      await (record.id == null ? table.add(record) : table.put(record as CatalogRecord))
      onSave()
    } catch (error) {
      console.error('Não foi possível salvar:', error)
      setFailed(true)
    }
  }

  const area = (key: keyof Texts, label: string, rows: number) => (
    <label><span className="input-label">{label}</span><textarea className="input" rows={rows} value={draft[key]} onChange={event => change({ [key]: event.target.value })} /></label>
  )

  return (
    <form className={styles.form} onSubmit={event => { event.preventDefault(); if (!problem) void save() }}>
      <div className={styles.fields}>
        <label><span className="input-label">Nome</span><input className="input" autoFocus value={draft.name} onChange={event => change({ name: event.target.value })} /></label>
        <label><span className="input-label">Nível</span><input className="input" type="number" min={0} value={draft.level} onChange={event => change({ level: Math.max(0, Math.floor(Number(event.target.value)) || 0) })} /></label>
        {isNpc ? (
          <>
            <label>
              <span className="input-label">Relação com o grupo</span>
              <select className="input select" value={draft.type} onChange={event => change({ type: event.target.value })}>
                {NPC_TYPES.map(type => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label>
              <span className="input-label">Lugar</span>
              <input
                className="input"
                list="lugares"
                value={PLACE_OPTIONS.find(({ id }) => id === draft.location) ? getPlaceName(draft.location) : draft.location}
                onChange={event => change({ location: PLACE_OPTIONS.find(({ name }) => name === event.target.value)?.id ?? event.target.value })}
              />
              <datalist id="lugares">{PLACE_OPTIONS.map(({ id, name }) => <option key={id} value={name} />)}</datalist>
            </label>
            <Choice label="Espécie" value={draft.species} options={SPECIES_OPTIONS} empty="Não informada" onChange={species => change({ species })} />
            <Choice label="Classe" value={draft.classId} options={CLASS_OPTIONS} empty="Nenhuma" onChange={classId => change({ classId })} />
            <Choice label="Personalidade" value={draft.personality} options={PERSONALITY_OPTIONS} empty="Não informada" onChange={personality => change({ personality })} />
            <label><span className="input-label">Idade</span><input className="input" type="number" min={0} value={draft.age} onChange={event => change({ age: Math.max(0, Math.floor(Number(event.target.value)) || 0) })} /></label>
          </>
        ) : (
          <>
            <Choice label="Elemento" value={draft.element} options={ELEMENT_OPTIONS} empty="Nenhum" onChange={element => change({ element })} />
            <Choice label="Tamanho" value={draft.size} options={SIZE_OPTIONS} empty="Não informado" onChange={size => change({ size })} />
            <Choice label="Núcleo" value={draft.coreSize} options={CORE_OPTIONS} empty="Nenhum" onChange={coreSize => change({ coreSize })} />
            <Choice label="Dieta" value={draft.diet} options={DIET_OPTIONS} empty="Não informada" onChange={diet => change({ diet })} />
          </>
        )}
      </div>
      <Attributes values={draft.attributes} onChange={attributes => change({ attributes })} />
      {area('description', 'Descrição', 4)}
      {isNpc && (
        <div className={styles.fields}>
          {area('possibleBenefit', 'O que pode trazer de bom', 2)}
          {area('possibleHarm', 'O que pode dar errado', 2)}
        </div>
      )}
      <Abilities value={draft.abilities} onChange={abilities => change({ abilities })} />
      {isNpc && area('notes', 'Notas do Mestre', 2)}
      <ImageField label="Imagem no mapa" image={draft.tokenImage} maxWidth={512} maxHeight={512} onChange={tokenImage => change({ tokenImage })} />
      {failed && <p role="alert" className={styles.alert}>Não foi possível salvar. Tente de novo.</p>}
      <div className={styles.buttons}>
        {problem && <span className="text-muted">{problem}</span>}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn btn-primary" disabled={problem !== ''}>{being ? 'Salvar' : 'Criar'}</button>
      </div>
    </form>
  )
}
