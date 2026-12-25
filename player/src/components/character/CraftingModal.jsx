import { Wrench, Plus, Trash2, X } from '@shared/icons/index.jsx'
import { BASE_ITEMS } from '@data/items/index.js'
import { BASE_MODIFICATIONS } from '@data/modifications/index.js'
import { applyWeaponModification, getWeaponModificationOptions, removeWeaponModification } from '@shared/utils/craftingWorkshop.js'
import { toInventoryItem } from '@shared/utils/itemTypes.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

const OPTIONS = getWeaponModificationOptions(BASE_MODIFICATIONS)

function getEquippedWeapon(equipment) {
  if (equipment?.mainHand) return equipment.mainHand
  const item = BASE_ITEMS.find(entry => entry.id === equipment?.['Right Hand'] && entry.category === 'weapons')
  return item ? toInventoryItem(item) : null
}

export default function CraftingModal({
  isOpen,
  onClose,
  playerEntity,
  onUpdatePlayer,
  addLog,
  wsSend,
}) {
  if (!isOpen || !playerEntity) return null

  const weapon = getEquippedWeapon(playerEntity.equipment)
  const current = BASE_MODIFICATIONS.find(mod => mod.id === weapon?.modifications?.[0])

  const commit = (result) => {
    sfx.init()
    if (!result.success) {
      sfx.play('combat_miss')
      addLog?.(`${result.message}`)
      return
    }
    sfx.play('turn_alert')
    onUpdatePlayer?.({
      ...playerEntity,
      equipment: { ...(playerEntity.equipment || {}), mainHand: result.updatedWeapon },
    })
    addLog?.(result.message)
    wsSend?.('chat_message', { text: result.message, timestamp: new Date().toISOString() })
  }

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: 16,
    }}>
      <div style={{
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 2,
        width: '100%',
        maxWidth: 520,
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              background: 'rgba(124, 194, 171, 0.15)',
              color: '#7cc2ab',
              width: 36,
              height: 36,
              borderRadius: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Wrench size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                Oficina de Armas
              </h3>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Cada arma pode ter uma modificação. Combine com o Mestre antes.
              </span>
            </div>
          </div>

          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {/* Selected Weapon Info */}
        {!weapon ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Nenhuma arma equipada na mão principal para modificar.
          </div>
        ) : (
          <>
            <div style={{
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 2,
              padding: '10px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {weapon.name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Dano: {weapon.damage || 'não definido'} | Modificação: {current ? current.name['pt-br'] : 'nenhuma'}
                </div>
              </div>

            </div>

            {/* Attachments List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
              {OPTIONS.map(mod => {
                const isInstalled = current?.id === mod.id
                return (
                  <div
                    key={mod.id}
                    style={{
                      background: 'var(--bg-primary)',
                      border: isInstalled ? '1px solid #7cc2ab' : '1px solid var(--border-subtle)',
                      borderRadius: 2,
                      padding: '8px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {mod.name['pt-br']}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          {mod.description['pt-br']}
                        </div>
                      </div>
                    </div>

                    {isInstalled ? (
                      <button
                        className="btn btn-xs btn-ghost"
                        onClick={() => commit(removeWeaponModification(weapon))}
                        style={{ color: '#e4573d', display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        <Trash2 size={12} /> Remover
                      </button>
                    ) : (
                      <button
                        className="btn btn-xs btn-primary"
                        onClick={() => commit(applyWeaponModification(weapon, mod))}
                        style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        <Plus size={12} /> {current ? 'Trocar' : 'Aplicar'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            Fechar Oficina
          </button>
        </div>
      </div>
    </div>
  )
}
