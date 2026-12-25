import { useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import CharacterForm from '@master/components/characters/CharacterForm.jsx'
import EvolutionModal from '@master/components/characters/EvolutionModal.jsx'
import EntityForm from '@master/components/entities/EntityForm.jsx'
import { useCampaign } from '@master/context/CampaignContext.jsx'
import Modal from '@shared/components/Modal.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getClassName, getPersonalityName } from '@shared/utils/catalogNames.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import CreatureForge from '../CreatureForge.tsx'
import type { CreatureRecord } from '../acervo.ts'
import Catalog from './Catalog.tsx'
import type { Grouping } from './Catalog.tsx'
import { ELEMENT_GLYPHS, getDietName, getElementName, getPlaceName, getSizeName, joinText, SIZE_ORDER } from './labels.ts'
import { getTable, useRecords } from './records.ts'
import type { CatalogRecord } from './records.ts'
import Sheet from './Sheet.tsx'

export interface CatalogPageProps {
  onContextMenu: (event: MouseEvent, record: CatalogRecord) => void
  onDelete: (record: CatalogRecord) => void
}

interface BeingPageProps extends CatalogPageProps {
  onAddToTable: (record: CatalogRecord) => void
  onEdit: (record: CatalogRecord) => void
}

const byLevel: Grouping = { id: 'nivel', label: 'Por nível', getGroup: record => `Nível ${record.level ?? 1}` }

const NPC_GROUPINGS: Grouping[] = [
  { id: 'lugar', label: 'Por lugar', getGroup: record => getPlaceName(record.location) },
  {
    id: 'relacao',
    label: 'Por relação',
    getGroup: record => getI18nText(record.type) || 'Neutro',
    order: ['Aliado', 'Neutro', 'Hostil', 'Comerciante', 'Guarda', 'Nobre'],
  },
  byLevel,
]

const CREATURE_GROUPINGS: Grouping[] = [
  { id: 'elemento', label: 'Por elemento', getGroup: record => getElementName(record.element) || 'Sem elemento' },
  { id: 'tamanho', label: 'Por tamanho', getGroup: record => getSizeName(record.size) || 'Sem tamanho', order: SIZE_ORDER },
  byLevel,
]

function getLevel(record: CatalogRecord): string {
  return record.level == null ? '' : `Nível ${record.level}`
}

function BeingActions({ record, extra, onAddToTable, onEdit, onDelete }: Omit<BeingPageProps, 'onContextMenu'> & { record: CatalogRecord, extra?: ReactNode }) {
  const [added, setAdded] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => { onAddToTable(record); setAdded(true) }}>
        <Glyph name={added ? 'certo' : 'marcador'} size={16} /> {added ? 'Colocar mais uma vez' : 'Colocar na mesa'}
      </button>
      {extra}
      <button type="button" className="btn btn-ghost" onClick={() => onEdit(record)}><Glyph name="lapis" size={16} /> Editar</button>
      <button type="button" className="btn btn-ghost" onClick={() => onDelete(record)}><Glyph name="lixeira" size={16} /> Excluir</button>
      {added && <span role="status">Está na mesa.</span>}
    </>
  )
}

export function HeroesPage({ onContextMenu, ...handlers }: BeingPageProps) {
  const { activeCampaign } = useCampaign() as { activeCampaign: { id: number } | null }
  const campaignId = activeCampaign?.id ?? 'coalizao'
  const { records, reload } = useRecords('characters')
  const [creating, setCreating] = useState(false)
  const [evolving, setEvolving] = useState<CatalogRecord | null>(null)
  const heroes = records?.filter(record => record.campaignId === campaignId).map(record => ({ ...record, entityType: 'hero' })) ?? null

  async function save(record: CatalogRecord, changes: Record<string, unknown>) {
    const table = getTable('characters')
    const updated = { ...(await table.get(record.id) ?? record), ...changes }
    await table.put(updated)
    window.dispatchEvent(new CustomEvent('vtp:roster_changed'))
    window.dispatchEvent(new CustomEvent('vtp:points_changed', { detail: updated }))
  }

  return (
    <>
      <Catalog
        id="herois"
        noun={['herói', 'heróis']}
        records={heroes}
        large
        emptyText="Nenhum herói por aqui ainda. Crie o primeiro e a aventura começa."
        getSummary={record => joinText(getClassName(record.classId), getLevel(record))}
        getSearchText={record => [getClassName(record.classId)]}
        renderMark={(record, size) => <EntityMark entity={record} name={record.name} size={size} />}
        renderActions={record => (
          <BeingActions
            key={record.id}
            record={record}
            {...handlers}
            extra={Number(record.level) >= 5 && !record.evolution && (
              <button type="button" className="btn btn-secondary" onClick={() => setEvolving(record)}>
                {Number(record.level) >= 10 ? 'TransEvoluir' : 'Evoluir classe'}
              </button>
            )}
          />
        )}
        renderDetail={record => <Sheet entity={record} onUpdate={changes => { void save(record, changes) }} />}
        onContextMenu={onContextMenu}
        actions={(
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Glyph name="mais" size={16} /> Novo herói
          </button>
        )}
      />
      <Modal isOpen={creating} onClose={() => setCreating(false)} title="Novo herói">
        <CharacterForm
          campaignId={campaignId}
          editCharacter={null}
          onSave={() => { setCreating(false); void reload() }}
          onCancel={() => setCreating(false)}
        />
      </Modal>
      <Modal isOpen={Boolean(evolving)} onClose={() => setEvolving(null)} title={Number(evolving?.level) >= 10 ? 'TransEvolução' : 'Evolução de classe'}>
        {evolving && (
          <EvolutionModal
            character={evolving}
            onSave={(updated: CatalogRecord) => { void save(evolving, updated); setEvolving(null) }}
            onClose={() => setEvolving(null)}
          />
        )}
      </Modal>
    </>
  )
}

export function NpcsPage({ onContextMenu, ...handlers }: BeingPageProps) {
  const { records, reload } = useRecords('npcs')
  const [creating, setCreating] = useState(false)
  const npcs = records?.map(record => ({ ...record, entityType: 'npc' })) ?? null

  return (
    <>
      <Catalog
        id="npcs"
        noun={['NPC', 'NPCs']}
        records={npcs}
        groupings={NPC_GROUPINGS}
        emptyText="Nenhum NPC cadastrado."
        getSummary={record => joinText(record.type, getLevel(record))}
        getSearchText={record => [record.type, getPlaceName(record.location), getPersonalityName(record.personality)]}
        renderMark={(record, size) => <EntityMark entity={record} name={record.name} size={size} />}
        renderActions={record => <BeingActions key={record.id} record={record} {...handlers} />}
        renderDetail={record => <Sheet entity={record} />}
        onContextMenu={onContextMenu}
        actions={(
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Glyph name="mais" size={16} /> Novo NPC
          </button>
        )}
      />
      <Modal isOpen={creating} onClose={() => setCreating(false)} title="Novo NPC">
        <EntityForm entityType="npc" onSave={() => { setCreating(false); void reload() }} onCancel={() => setCreating(false)} />
      </Modal>
    </>
  )
}

export function BestiaryPage({ onContextMenu, ...handlers }: BeingPageProps) {
  const { records, reload } = useRecords('creatures')
  const [creating, setCreating] = useState(false)
  const [forging, setForging] = useState(false)
  const creatures = records?.map(record => ({ ...record, entityType: 'creature' })) ?? null

  async function saveForged(creature: CreatureRecord) {
    await getTable('creatures').put({ ...creature, isCustom: 1 })
    await reload()
  }

  return (
    <>
      <Catalog
        id="bestiario"
        noun={['criatura', 'criaturas']}
        records={creatures}
        groupings={CREATURE_GROUPINGS}
        emptyText="O bestiário está vazio. Paz, por enquanto."
        getSummary={record => joinText(getLevel(record), getSizeName(record.size))}
        getSearchText={record => [getElementName(record.element), getSizeName(record.size), getDietName(record.diet)]}
        renderMark={(record, size) => <EntityMark entity={record} name={record.name} size={size} />}
        renderHint={record => ELEMENT_GLYPHS[String(record.element)] && (
          <span title={getElementName(record.element)}><Glyph name={ELEMENT_GLYPHS[String(record.element)]} size={18} /></span>
        )}
        renderActions={record => <BeingActions key={record.id} record={record} {...handlers} />}
        renderDetail={record => <Sheet entity={record} />}
        onContextMenu={onContextMenu}
        actions={(
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setForging(true)}>Forja de criaturas</button>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Glyph name="mais" size={16} /> Nova criatura
            </button>
          </>
        )}
      />
      <Modal isOpen={creating} onClose={() => setCreating(false)} title="Nova criatura">
        <EntityForm entityType="creature" onSave={() => { setCreating(false); void reload() }} onCancel={() => setCreating(false)} />
      </Modal>
      {forging && <CreatureForge creatures={(records ?? []) as unknown as CreatureRecord[]} onClose={() => setForging(false)} onSave={saveForged} />}
    </>
  )
}
