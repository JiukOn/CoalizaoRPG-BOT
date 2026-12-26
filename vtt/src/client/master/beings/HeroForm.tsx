import { useState } from 'react'
import { BASE_AURAS } from '@data/auras/index.ts'
import { BASE_ITEMS } from '@data/items/index.ts'
import { Glyph } from '../../ui/Glyph.tsx'
import { createBlankHero } from './blankHero.ts'
import { getI18nText } from '../../../rules/text.ts'
import { toInventoryList } from '../../../rules/items.ts'
import { TENDENCY_OPTIONS, toTendencyList } from '../../../content/tendencies.ts'
import { ATTRIBUTES, type Attribute } from '../../../rules/attributes.ts'
import { changeOutfit, EQUIPMENT_SLOTS, findItemSlot, normalizeEquipment, resolveItem, type Equipment, type Item, type Wearer } from '../../../rules/equipment.ts'
import { MAX_LEVEL } from '../../../rules/level.ts'
import { randomInt } from '../../../rules/random.ts'
import { getTable, type CatalogRecord } from '../catalog/records.ts'
import ImageField from '../story/ImageField.tsx'
import Abilities from './Abilities.tsx'
import Attributes from './Attributes.tsx'
import { chooseClass, getPointsLeft, toHeroChanges, toHeroDraft, type HeroDraft, type StoredBeing } from './draft.ts'
import { CLASSES, CLASS_OPTIONS, getMixedSpecies, getPrimarySpecies, PERSONALITY_OPTIONS, PURE_SPECIES, toSpeciesId } from './options.ts'
import styles from './Beings.module.css'

interface Props {
  campaignId: string | number
  hero: StoredBeing | null
  onSave: () => void
  onCancel: () => void
}

type Page = 'identity' | 'class' | 'outfit'

const PAGES: [Page, string][] = [['identity', 'Identidade'], ['class', 'Classe e atributos'], ['outfit', 'Equipamento']]
const MAX_TENDENCIES = 3
const ITEMS = BASE_ITEMS as (Item & { id: string })[]
const ITEMS_BY_ID = new Map(ITEMS.map(item => [item.id, item]))

function findProblem(draft: HeroDraft, isNew: boolean): string {
  if (!draft.name.trim()) return 'Falta o nome.'
  if (!draft.classId) return 'Falta a classe.'
  const left = getPointsLeft(draft)
  if (!isNew || left === 0) return ''
  return left > 0 ? `Falta distribuir ${left} ${left === 1 ? 'ponto' : 'pontos'}.` : `Há ${-left} ${left === -1 ? 'ponto' : 'pontos'} a mais.`
}

function toRecord(draft: HeroDraft, hero: StoredBeing | null, campaignId: string | number): StoredBeing {
  const base = { ...createBlankHero(campaignId), ...hero }
  const { equipment, ...changes } = toHeroChanges(draft, hero)
  const wearer = {
    ...base,
    ...changes,
    equipment: normalizeEquipment(hero?.equipment as Equipment | undefined),
    inventory: toInventoryList(base.inventory, ITEMS_BY_ID),
  } as unknown as Wearer
  const record = { ...changeOutfit(wearer, equipment as Equipment, ITEMS_BY_ID) } as StoredBeing
  for (const old of ['speciesPrimary', 'speciesSecondary', 'skill1Id', 'skill2Id', 'backstory']) delete record[old]
  return record
}

const openDraft = (hero: StoredBeing | null) => toHeroDraft(hero, { toSpeciesId, toTendencies: toTendencyList as (value: unknown) => string[] })

function keepNewer(record: StoredBeing, hero: StoredBeing, latest: StoredBeing, campaignId: string | number): StoredBeing {
  const before = toRecord(openDraft(hero), hero, campaignId)
  const edited = Object.entries(record).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]))
  return { ...toRecord(openDraft(latest), latest, campaignId), ...Object.fromEntries(edited) }
}

export default function HeroForm({ campaignId, hero, onSave, onCancel }: Props) {
  const isNew = !hero
  const [page, setPage] = useState<Page>('identity')
  const [draft, setDraft] = useState(() => openDraft(hero))
  const [alignment, setAlignment] = useState('')
  const [failed, setFailed] = useState(false)
  const change = (changes: Partial<HeroDraft>) => setDraft(current => ({ ...current, ...changes }))
  const problem = findProblem(draft, isNew)
  const heroClass = CLASSES.find(({ id }) => id === draft.classId)
  const left = getPointsLeft(draft)

  const save = async () => {
    try {
      const record = toRecord(draft, hero, campaignId)
      if (record.id == null) await getTable('characters').add({ ...record, createdAt: new Date().toISOString() })
      else {
        const latest = await getTable('characters').get(record.id)
        await getTable('characters').put((hero && latest ? keepNewer(record, hero, latest, campaignId) : record) as CatalogRecord)
      }
      window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
      onSave()
    } catch (error) {
      console.error('Não foi possível salvar o herói:', error)
      setFailed(true)
    }
  }

  const addAlignment = () => {
    if (!alignment.trim()) return
    change({ alignments: [...draft.alignments, alignment.trim()] })
    setAlignment('')
  }

  const toggleTendency = (id: string) => change({
    tendencies: draft.tendencies.includes(id) ? draft.tendencies.filter(other => other !== id) : [...draft.tendencies, id],
  })

  const wear = (slot: string, text: string) => {
    const known = ITEMS.find(item => getI18nText(item.name).toLowerCase() === text.trim().toLowerCase())
    change({ equipment: { ...draft.equipment, [slot]: known ? known.id : text ? { id: text, name: text } : null } })
  }

  return (
    <form className={styles.form} onSubmit={event => { event.preventDefault(); if (!problem) void save() }}>
      <div className="segmented">
        {PAGES.map(([id, name]) => <button key={id} type="button" className={page === id ? 'is-on' : ''} aria-pressed={page === id} onClick={() => setPage(id)}>{name}</button>)}
      </div>

      {page === 'identity' && (
        <>
          <div className={styles.fields}>
            <label><span className="input-label">Nome</span><input className="input" value={draft.name} onChange={event => change({ name: event.target.value })} /></label>
            <label><span className="input-label">Sobrenome</span><input className="input" value={draft.surname} onChange={event => change({ surname: event.target.value })} /></label>
            <label><span className="input-label">Idade</span><input className="input" type="number" min={1} value={draft.age} onChange={event => change({ age: Math.max(1, Math.floor(Number(event.target.value)) || 1) })} /></label>
            <label>
              <span className="input-label">Espécie</span>
              <select className="input select" value={draft.species} onChange={event => change({ species: event.target.value, ...(event.target.value === PURE_SPECIES || event.target.value === draft.species2 ? { species2: '' } : {}) })}>
                <option value="">Escolha</option>
                {getPrimarySpecies(draft.species).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label>
              <span className="input-label">Segunda espécie</span>
              <select className="input select" disabled={!draft.species || draft.species === PURE_SPECIES} value={draft.species2} onChange={event => change({ species2: event.target.value })}>
                <option value="">{draft.species === PURE_SPECIES ? 'Anjos são puros' : 'Nenhuma'}</option>
                {getMixedSpecies(draft.species, draft.species2).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label>
              <span className="input-label">Personalidade</span>
              <select className="input select" value={draft.personality} onChange={event => change({ personality: event.target.value })}>
                <option value="">Escolha</option>
                {PERSONALITY_OPTIONS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label>
              <span className="input-label">Aura</span>
              <select className="input select" value={draft.aura} onChange={event => change({ aura: event.target.value })}>
                <option value="">Nenhuma</option>
                {(BASE_AURAS as { id: string, name: unknown }[]).map(({ id, name }) => <option key={id} value={id}>{getI18nText(name)}</option>)}
              </select>
            </label>
          </div>
          <fieldset className={styles.group}>
            <legend className="input-label">Tendências, até {MAX_TENDENCIES}</legend>
            <div className={styles.chips}>
              {TENDENCY_OPTIONS.map(({ id, name }: { id: string, name: string }) => {
                const isOn = draft.tendencies.includes(id)
                return <button key={id} type="button" className={`btn btn-sm ${isOn ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={isOn} disabled={!isOn && draft.tendencies.length >= MAX_TENDENCIES} onClick={() => toggleTendency(id)}>{name}</button>
              })}
            </div>
          </fieldset>
          <fieldset className={styles.group}>
            <legend className="input-label">Alinhamentos</legend>
            {draft.alignments.length > 0 && (
              <div className={styles.chips}>
                {draft.alignments.map((text, index) => <button key={`${text}-${index}`} type="button" className="btn btn-secondary btn-sm" aria-label={`Tirar ${text}`} onClick={() => change({ alignments: draft.alignments.toSpliced(index, 1) })}>{text} <Glyph name="fechar" size={12} /></button>)}
              </div>
            )}
            <div className={styles.adding}>
              <input className="input" aria-label="Novo alinhamento" placeholder="Leal ao Rei" value={alignment} onChange={event => setAlignment(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addAlignment() } }} />
              <button type="button" className="btn btn-secondary" disabled={!alignment.trim()} onClick={addAlignment}><Glyph name="mais" size={16} /> Incluir</button>
            </div>
          </fieldset>
          <label><span className="input-label">Frase de efeito</span><input className="input" value={draft.catchphrase} onChange={event => change({ catchphrase: event.target.value })} /></label>
          {draft.catchphrase && (
            <div className={styles.fields}>
              <label>
                <span className="input-label">Atributo da frase</span>
                <select className="input select" value={draft.catchphraseAttribute} onChange={event => change({ catchphraseAttribute: event.target.value as Attribute | '' })}>
                  <option value="">Coringa, escolhe ao falar</option>
                  {ATTRIBUTES.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
                </select>
              </label>
              <label><span className="input-label">Bônus da frase</span><input className="input" type="number" min={1} max={5} value={draft.catchphraseValue} onChange={event => change({ catchphraseValue: Number(event.target.value) || 1 })} /></label>
            </div>
          )}
          <label><span className="input-label">Aparência</span><textarea className="input" rows={2} value={draft.appearance} onChange={event => change({ appearance: event.target.value })} /></label>
          <label><span className="input-label">História</span><textarea className="input" rows={3} value={draft.history} onChange={event => change({ history: event.target.value })} /></label>
          <ImageField label="Imagem no mapa" image={draft.tokenImage} maxWidth={512} maxHeight={512} onChange={tokenImage => change({ tokenImage })} />
          <div className={styles.adding}>
            <label><span className="input-label">Senha do jogador (opcional)</span><input className="input" value={draft.password} onChange={event => change({ password: event.target.value })} /></label>
            <button type="button" className="btn btn-secondary" onClick={() => change({ password: String(randomInt(1000, 9999, Math.random)) })}>Sortear</button>
          </div>
        </>
      )}

      {page === 'class' && (
        <>
          <div className={styles.fields}>
            <label>
              <span className="input-label">Classe</span>
              <select className="input select" value={draft.classId} onChange={event => setDraft(current => chooseClass(current, CLASSES.find(({ id }) => id === event.target.value), heroClass))}>
                <option value="">Escolha</option>
                {CLASS_OPTIONS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label><span className="input-label">Nível</span><input className="input" type="number" min={1} max={MAX_LEVEL} value={draft.level} onChange={event => change({ level: Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number(event.target.value)) || 1)) })} /></label>
          </div>
          {heroClass && <p className="text-muted">{getI18nText(heroClass.description)}</p>}
          <p role="status" className={styles.points} data-left={left !== 0}>{left === 0 ? 'Todos os pontos do nível distribuídos.' : left > 0 ? `Pontos do nível para distribuir: ${left}` : `Pontos acima do nível: ${-left}`}</p>
          <Attributes values={draft.attributes} multipliers={draft.multipliers} locked={heroClass?.lockEnr ? ['enr'] : []} onChange={attributes => change({ attributes })} />
          <Abilities value={draft.abilities} onChange={abilities => change({ abilities })} />
        </>
      )}

      {page === 'outfit' && (
        <div className={styles.fields}>
          {EQUIPMENT_SLOTS.map(({ key, label }) => (
            <label key={key}>
              <span className="input-label">{label}</span>
              <input className="input" list={`itens-${key}`} placeholder="Escolha ou escreva" value={getI18nText(resolveItem(draft.equipment[key], ITEMS_BY_ID)?.name)} onChange={event => wear(key, event.target.value)} />
              <datalist id={`itens-${key}`}>
                {ITEMS.filter(item => findItemSlot(item, ITEMS_BY_ID) === key || (key === 'Left Hand' && item.category === 'weapons')).map(item => <option key={item.id} value={getI18nText(item.name)} />)}
              </datalist>
            </label>
          ))}
        </div>
      )}

      {failed && <p role="alert" className={styles.alert}>Não foi possível salvar. Tente de novo.</p>}
      <div className={styles.buttons}>
        {problem && <span className="text-muted">{problem}</span>}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn btn-primary" disabled={problem !== ''}>{isNew ? 'Criar herói' : 'Salvar'}</button>
      </div>
    </form>
  )
}
