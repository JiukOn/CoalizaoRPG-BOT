/* EquipmentSlots.jsx — Visual active equipment slots for character sheet */
import { EQUIPMENT_SLOTS, normalizeEquipment, resolveItem } from '@rules/equipment.ts'
import { getWornItems } from '@rules/durability.ts'
import { Swords, Shield, Shirt, Sparkles, X } from '@shared/icons/index.jsx'

const SLOT_ICONS = { 'Right Hand': Swords, 'Left Hand': Shield, 'Hand Accessories': Sparkles }
const SLOT_COLOR = '#dcb765'

export default function EquipmentSlots({ equipment, itemsById, onUnequipSlot }) {
  const worn = normalizeEquipment(equipment)
  const durability = Object.fromEntries(getWornItems({ equipment }, itemsById).map(entry => [entry.slot, entry]))

  return (
    <div style={{
      background: 'var(--bg-secondary)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 2,
      padding: '14px 16px',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}>
      <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
        Equipamento Ativo
      </span>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
        {EQUIPMENT_SLOTS.map(slot => {
          const item = resolveItem(worn[slot.key], itemsById)
          const Icon = SLOT_ICONS[slot.key] || Shirt

          return (
            <div
              key={slot.key}
              style={{
                background: 'var(--bg-primary)',
                border: `1px solid ${item ? SLOT_COLOR : 'var(--border-subtle)'}`,
                borderRadius: 2,
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                <div style={{
                  background: `${SLOT_COLOR}18`,
                  color: SLOT_COLOR,
                  width: 32,
                  height: 32,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <Icon size={16} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{slot.label}</span>
                  <span style={{
                    fontSize: '0.85rem',
                    fontWeight: item ? 700 : 500,
                    color: item ? 'var(--text-primary)' : 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}>
                    {item?.name || 'Vazio'}
                  </span>
                  {item?.damage && (
                    <span style={{ fontSize: '0.82rem', color: SLOT_COLOR }}>
                      Dano: {item.damage}
                    </span>
                  )}
                  {durability[slot.key] && (
                    <span style={{ fontSize: '0.82rem', color: durability[slot.key].dp === 0 ? '#e4573d' : 'var(--text-muted)' }}>
                      {durability[slot.key].dp === 0 ? 'Quebrado' : `Durabilidade ${durability[slot.key].dp}/${durability[slot.key].dpMax}`}
                    </span>
                  )}
                </div>
              </div>

              {item && onUnequipSlot && (
                <button
                  onClick={() => onUnequipSlot(slot.key)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Desequipar"
                  aria-label={`Desequipar ${item.name}`}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
