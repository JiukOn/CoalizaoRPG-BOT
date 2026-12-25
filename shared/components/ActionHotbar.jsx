/* ActionHotbar.jsx — 9-Slot Draggable HUD Action Hotbar (Keys 1-9) for Coalizão RPG */
import { useState, useEffect, useCallback } from 'react'
import { Swords, Crosshair, Zap, Shield, Eye, MessageCircle, Flame, Skull, Dices, Edit3 } from '@shared/icons/index.jsx'
import { loadHotbar, saveHotbar, resolveMacroCommand } from '@shared/utils/actionHotbar.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

const ICON_MAP = {
  swords: Swords,
  crosshair: Crosshair,
  zap: Zap,
  shield: Shield,
  eye: Eye,
  'message-circle': MessageCircle,
  flame: Flame,
  skull: Skull,
  dices: Dices,
}

export default function ActionHotbar({ entity = null, onExecuteCommand, docked = false }) {
  const [slots, setSlots] = useState(() => loadHotbar())
  const [editingSlot, setEditingSlot] = useState(null)
  const [editLabel, setEditLabel] = useState('')
  const [editCommand, setEditCommand] = useState('')
  const [editColor, setEditColor] = useState('#7cc2ab')
  const [hoveredSlot, setHoveredSlot] = useState(null)

  const triggerSlot = useCallback((slot) => {
    if (!slot || !slot.command) return
    sfx.init()
    sfx.play('dice_roll')
    const resolved = resolveMacroCommand(slot.command, entity)
    onExecuteCommand?.(resolved)
  }, [entity, onExecuteCommand])

  // Keyboard shortcut listener 1-9
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore if typing in text inputs or editable elements
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) {
        return
      }
      // Ignore if any modal is active on screen
      if (document.querySelector('.modal-backdrop, [role="dialog"], .dialog-overlay')) {
        return
      }
      const keyNum = parseInt(e.key, 10)
      if (keyNum >= 1 && keyNum <= 9) {
        e.preventDefault()
        const slot = slots.find(s => s.id === keyNum)
        if (slot) triggerSlot(slot)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [slots, triggerSlot])

  const openEditor = (slot) => {
    setEditingSlot(slot)
    setEditLabel(slot.label)
    setEditCommand(slot.command)
    setEditColor(slot.color || '#7cc2ab')
  }

  const saveSlotEdit = () => {
    if (!editingSlot) return
    const updated = slots.map(s => s.id === editingSlot.id ? {
      ...s,
      label: editLabel.trim() || `Slot ${s.id}`,
      command: editCommand.trim(),
      color: editColor,
    } : s)
    setSlots(updated)
    saveHotbar(updated)
    setEditingSlot(null)
  }

  return (
    <div
      className={docked ? undefined : 'plate'}
      style={docked
        ? { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }
        : { display: 'inline-flex', gap: 4 }}
    >
      {slots.map(slot => {
        const IconComponent = ICON_MAP[slot.icon] || Swords
        const isHovered = hoveredSlot === slot.id

        return (
          <div
            key={slot.id}
            style={{ position: 'relative' }}
            onMouseEnter={() => setHoveredSlot(slot.id)}
            onMouseLeave={() => setHoveredSlot(null)}
          >
            <button
              onClick={() => triggerSlot(slot)}
              onContextMenu={(e) => {
                e.preventDefault()
                openEditor(slot)
              }}
              className="btn btn-icon"
              style={{
                width: docked ? '100%' : 40,
                height: docked ? 56 : 40,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--bg-tertiary)',
                border: `1px solid ${isHovered ? slot.color || 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                borderRadius: 2,
                color: slot.color || 'var(--text-primary)',
                boxShadow: isHovered ? `0 0 10px ${slot.color || 'var(--accent-primary)'}55` : 'none',
                transition: 'all 0.15s ease',
                cursor: 'pointer',
              }}
            >
              <IconComponent size={16} />
              
              {/* Shortcut Key Badge */}
              <span
                style={{
                  position: 'absolute',
                  top: 2,
                  left: 3,
                  fontSize: '0.82rem',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  lineHeight: 1,
                }}
              >
                {slot.id}
              </span>
            </button>

            {/* Rich LitRPG Tooltip on Hover */}
            {isHovered && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 'calc(100% + 8px)',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: 'rgba(10, 10, 16, 0.95)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 2,
                  padding: '6px 10px',
                  whiteSpace: 'nowrap',
                  zIndex: 10000,
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)',
                  pointerEvents: 'none',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  [{slot.id}] {slot.label}
                </div>
                {slot.command && (
                  <div style={{ fontSize: '0.82rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', marginTop: 2 }}>
                    {slot.command}
                  </div>
                )}
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  Clique esquerdo: Usar · Direito: Editar
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* Edit Slot Modal */}
      {editingSlot && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setEditingSlot(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 2,
              padding: 16,
              width: 320,
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
            }}
          >
            <h4 style={{ margin: '0 0 12px', fontSize: '0.9rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Edit3 size={15} color="var(--accent-primary)" /> Configurar Macro [Slot {editingSlot.id}]
            </h4>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Nome / Rótulo da Ação:
                </label>
                <input
                  type="text"
                  value={editLabel}
                  onChange={e => setEditLabel(e.target.value)}
                  className="input"
                  style={{ width: '100%', fontSize: '0.82rem', padding: '4px 8px' }}
                  placeholder="Ex: Ataque Espada, /r 1d20+frc"
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Comando / Fórmula Canônica:
                </label>
                <input
                  type="text"
                  value={editCommand}
                  onChange={e => setEditCommand(e.target.value)}
                  className="input"
                  style={{ width: '100%', fontSize: '0.82rem', padding: '4px 8px' }}
                  placeholder="Ex: /r 1d20+frc ou 1d4+2"
                />
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Tags dinâmicas suportadas: <code>+frc</code>, <code>+dex</code>, <code>+vit</code>, <code>+int</code>, <code>+crm</code>, <code>+res</code>, <code>+pre</code>, <code>+enr</code>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Cor do Ícone:
                </label>
                <input
                  type="color"
                  value={editColor}
                  onChange={e => setEditColor(e.target.value)}
                  style={{ width: '100%', height: 28, border: 'none', borderRadius: 2, cursor: 'pointer' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditingSlot(null)}
                  style={{ flex: 1 }}
                >
                  Cancelar
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={saveSlotEdit}
                  style={{ flex: 1 }}
                >
                  Salvar Macro
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
