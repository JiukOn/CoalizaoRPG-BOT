/* CharacterSheet.jsx — Full character sheet display */
import {
  Heart, Shield, Zap, Swords, Star, Sparkles, Eye,
  Crown, Shirt, Hand, Footprints, CircleDot, Package,
  Clock, ToggleLeft, ToggleRight
} from '@shared/icons/index.jsx'
import { ATTRIBUTES, getBonus } from '../../utils/characterUtils'
import { BASE_ITEMS } from '@data/items/index.js'
import { EQUIPMENT_SLOTS, normalizeEquipment, resolveItem } from '@shared/utils/equipment.js'
import { BASE_AURAS, AURA_RULES } from '@data/auras/index'
import { ABILITY_GROUPS, listAbilities } from '@shared/utils/abilityCatalog.js'
import { getClassName, getSpeciesName } from '@shared/utils/catalogNames.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import { toInventoryList } from '@shared/utils/tableEntity.js'
import { getFinalAttribute } from '@shared/utils/attributeRules.js'
import { calculateLevelProgress } from '@shared/utils/levelProgression.js'

const SLOT_ICONS = {
  Head: Crown, Face: Eye, Neck: CircleDot, Chest: Shirt, Back: Shirt,
  'Right Hand': Swords, 'Left Hand': Shield, 'Hand Accessories': Hand, Legs: Footprints, Feet: Footprints,
}
const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

export default function CharacterSheet({ character, onUpdate }) {
  if (!character) return null

  const progress = calculateLevelProgress(character.xp, character.level)

  const auraData = BASE_AURAS.find(a => a.id === character.aura || a.name === character.aura)

  const abilities = listAbilities(character.abilities)
  const inventory = toInventoryList(character.inventory, ITEMS_BY_ID)

  function togglePoint(field) {
    onUpdate?.({ ...character, [field]: !character[field] })
  }

  return (
    <div className="character-sheet">
      {/* ── Header ─────────────────────────────────────── */}
      <div className="cs-header">
        <div className="cs-avatar" style={{ background: character.tokenColor || 'var(--accent-primary)' }}>
          {character.tokenImage
            ? <img src={character.tokenImage} alt={getI18nText(character.name)} />
            : <span>{getI18nText(character.name)?.[0] || '?'}</span>
          }
        </div>
        <div className="cs-identity">
          <h2 className="cs-name">{getI18nText(character.name)} {getI18nText(character.surname)}</h2>
          <div className="cs-meta">
            {character.classId && <span className="badge badge-accent">{getClassName(character.classId)}</span>}
            {character.species && <span className="badge badge-info">{getSpeciesName(character.species)}</span>}
            <span className="badge badge-warning">Nível {character.level}</span>
          </div>
          <div className="cs-xp-bar">
            <div className="cs-xp-fill" style={{ width: `${progress.progressPercent}%` }} />
            <span className="cs-xp-text">{progress.xp}{progress.nextLevelXp ? `/${progress.nextLevelXp}` : ''} XP</span>
          </div>
        </div>
      </div>

      <div className="divider" />

      {/* ── NPC / Creature Specials ────────────────────── */}
      {character.type === 'npc' && (
        <section className="cs-section bg-soft-info" style={{ borderRadius: 2, padding: '10px' }}>
          <h3 className="cs-section-title"><Star size={16} /> Detalhes do NPC</h3>
          <div className="cs-npc-details">
            <div className="cs-detail-box">
              <strong>Benefício:</strong> {character.possibleBenefit?.['pt-br'] || character.possibleBenefit || 'Nenhum'}
            </div>
            <div className="cs-detail-box">
              <strong>Malefício:</strong> {character.possibleHarm?.['pt-br'] || character.possibleHarm || 'Nenhum'}
            </div>
          </div>
        </section>
      )}

      {character.type === 'creature' && (
        <section className="cs-section bg-soft-accent" style={{ borderRadius: 2, padding: '10px' }}>
          <h3 className="cs-section-title"><Zap size={16} /> Dados da Criatura</h3>
          <div className="cs-creature-meta">
            <div className="badge badge-warning">Núcleo: {character.core} (+{
              character.core === 'pequeno' ? 1 : 
              character.core === 'medio' ? 2 : 
              character.core === 'grande' ? 3 : 
              character.core === 'colossal' ? 4 : 0
            } Energia)</div>
            <div className="badge badge-info">Tamanho: {character.size}</div>
            {character.elements?.length > 0 && (
              <div className="cs-elements-list" style={{ marginTop: '5px' }}>
                {character.elements.map(el => <span key={el} className="badge badge-secondary">{el}</span>)}
              </div>
            )}
          </div>
        </section>
      )}

      {(character.type === 'npc' || character.type === 'creature') && <div className="divider" />}

      {/* ── Attributes Grid ─────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Zap size={16} /> Atributos</h3>
        <div className="cs-attr-grid">
          {ATTRIBUTES.map(attr => {
            const base = character.attributes?.[attr.key] || 0
            const mult = character.multipliers?.[attr.key] ?? 1
            const temp = character.tempModifiers?.[attr.key] || 0
            const final_ = getFinalAttribute(character, attr.key)
            const bonus = getBonus(final_)
            return (
              <div key={attr.key} className="cs-attr-card">
                <div className="cs-attr-abbr">{attr.abbr}</div>
                <div className="cs-attr-final stat-value">{final_}</div>
                <div className="cs-attr-detail">
                  <span className="text-muted">{base}</span>
                  {mult !== 1 && <span className="text-muted">x{mult}</span>}
                  {temp !== 0 && <span className={temp > 0 ? 'text-success' : 'text-danger'}>{temp > 0 ? '+' : ''}{temp}</span>}
                </div>
                <div className="cs-attr-bonus">+{bonus}</div>
              </div>
            )
          })}
        </div>
      </section>

      <div className="divider" />

      {/* ── Special Points ──────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Star size={16} /> Pontos Especiais</h3>
        <div className="cs-special-row">
          <button
            className={`cs-point-toggle ${character.stylePoint ? 'cs-point-active' : ''}`}
            onClick={() => togglePoint('stylePoint')}
            title="Ponto de Estilo"
          >
            {character.stylePoint ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
            <span>Ponto de Estilo</span>
            <span className="badge badge-accent">{character.stylePoint ? '1/1' : '0/1'}</span>
          </button>
          <button
            className={`cs-point-toggle ${character.creativityPoint ? 'cs-point-active' : ''}`}
            onClick={() => togglePoint('creativityPoint')}
            title="Ponto de Criatividade"
          >
            {character.creativityPoint ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
            <span>Ponto de Criatividade</span>
            <span className="badge badge-accent">{character.creativityPoint ? '1/1' : '0/1'}</span>
          </button>
        </div>
      </section>

      <div className="divider" />

      {/* ── Equipment ───────────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Shield size={16} /> Equipamento</h3>
        <div className="cs-equip-grid">
          {EQUIPMENT_SLOTS.map(slot => {
            const item = resolveItem(normalizeEquipment(character.equipment)[slot.key], ITEMS_BY_ID)
            const Icon = SLOT_ICONS[slot.key]
            return (
              <div key={slot.key} className={`cs-equip-slot ${item ? 'cs-equip-filled' : ''}`}>
                <Icon size={18} />
                <span className="cs-equip-label">{slot.label}</span>
                <span className="cs-equip-item">{item ? getI18nText(item.name || item) : '—'}</span>
              </div>
            )
          })}
        </div>
      </section>

      <div className="divider" />

      {/* ── Abilities ───────────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Sparkles size={16} /> Habilidades</h3>
        {abilities.length > 0 ? (
          <div className="cs-ability-list">
            {abilities.map((ab, i) => (
              <div key={i} className="cs-ability-item card">
                <div className="cs-ability-name">{getI18nText(ab.name || ab)}</div>
                {ab.description && <div className="cs-ability-desc text-muted">{getI18nText(ab.description)}</div>}
                {ab.group && <span className="badge badge-accent">{ABILITY_GROUPS[ab.group]?.label || ab.group}</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted" style={{ fontSize: '0.85rem' }}>Nenhuma habilidade vinculada.</p>
        )}
      </section>

      <div className="divider" />

      {/* ── Active Effects ──────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Clock size={16} /> Efeitos Ativos</h3>
        {character.activeEffects?.length > 0 ? (
          <div className="cs-effects-list">
            {character.activeEffects.map((ef, i) => (
              <div key={i} className="cs-effect-item">
                <span className="cs-effect-name">{getI18nText(ef.name || ef)}</span>
                {ef.duration != null && (
                  <span className="badge badge-warning">{ef.duration} turno{ef.duration !== 1 ? 's' : ''}</span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted" style={{ fontSize: '0.85rem' }}>Nenhum efeito ativo.</p>
        )}
      </section>

      <div className="divider" />

      {/* ── Inventory ───────────────────────────────────── */}
      <section className="cs-section">
        <h3 className="cs-section-title"><Package size={16} /> Inventário</h3>
        {inventory.length > 0 ? (
          <div className="cs-inventory-grid">
            {inventory.map((item, i) => (
              <div key={i} className="cs-inv-item card">
                <span>{getI18nText(item.name || item)}</span>
                {item.quantity > 1 && <span className="badge badge-info">x{item.quantity}</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted" style={{ fontSize: '0.85rem' }}>Inventário vazio.</p>
        )}
        <div className="cs-ouris">
          <span className="stat-label">Ouris</span>
          <span className="stat-value">{character.ouris || 0}</span>
        </div>
      </section>

      {/* ── Aura ────────────────────────────────────────── */}
      {(character.aura || auraData) && (
        <>
          <div className="divider" />
          <section className="cs-section">
            <h3 className="cs-section-title"><Eye size={16} /> Aura</h3>
            {auraData ? (
              <div className="cs-aura card">
                <div className="cs-aura-name">{getI18nText(auraData.name)}</div>
                <p className="text-muted" style={{ fontSize: '0.85rem' }}>{getI18nText(auraData.description)}</p>
                <div className="cs-aura-meta">
                  <span className="badge badge-accent">{getI18nText(auraData.effect)}</span>
                  <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                    Alcance: {6 + character.level}m | Duração: {AURA_RULES.duration}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.85rem' }}>{getI18nText(character.aura)}</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}
