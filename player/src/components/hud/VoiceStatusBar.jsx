/* VoiceStatusBar.jsx — Integrated P2P voice chat toolbar and speaking indicator */
import { useState } from 'react'
import { Radio, Glyph } from '@shared/icons/index.jsx'

export default function VoiceStatusBar({
  activeUsers = [],
  isSpeaking = false,
  onToggleMute,
  onToggleDeafen,
}) {
  const [isMuted, setIsMuted] = useState(false)
  const [isDeafened, setIsDeafened] = useState(false)
  const [showUsers, setShowUsers] = useState(false)

  const handleMuteClick = () => {
    const next = !isMuted
    setIsMuted(next)
    onToggleMute?.(next)
  }

  const handleDeafenClick = () => {
    const next = !isDeafened
    setIsDeafened(next)
    onToggleDeafen?.(next)
  }

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', position: 'relative' }}>
      <button
        className="btn btn-ghost btn-icon"
        onClick={handleMuteClick}
        aria-pressed={isMuted}
        aria-label={isMuted ? 'Ligar microfone' : 'Desligar microfone'}
        title={isMuted ? 'Ligar microfone' : 'Desligar microfone'}
        style={{ color: isMuted ? 'var(--color-danger)' : isSpeaking ? 'var(--hero)' : undefined }}
      >
        <Glyph name={isMuted ? 'semVoz' : 'voz'} />
      </button>
      <button
        className="btn btn-ghost btn-icon voice-extra"
        onClick={handleDeafenClick}
        aria-pressed={isDeafened}
        aria-label={isDeafened ? 'Ouvir a chamada' : 'Silenciar a chamada'}
        title={isDeafened ? 'Ouvir a chamada' : 'Silenciar a chamada'}
        style={{ color: isDeafened ? 'var(--color-danger)' : undefined }}
      >
        <Glyph name={isDeafened ? 'mudo' : 'fone'} />
      </button>
      {activeUsers.length > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={() => setShowUsers(!showUsers)} aria-expanded={showUsers} title="Quem está na chamada">
          <Glyph name="grupo" size={16} /> {activeUsers.length}
        </button>
      )}

      {/* Users Popover */}
      {showUsers && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 10px)',
          right: 0,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 2,
          padding: 8,
          minWidth: 140,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          zIndex: 9999,
        }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            Na Chamada de Voz
          </span>
          {activeUsers.map((u, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
              <Radio size={11} style={{ color: u.isSpeaking ? '#9bbf74' : 'var(--text-muted)' }} />
              <span style={{ color: u.isSpeaking ? '#9bbf74' : 'var(--text-primary)', fontWeight: u.isSpeaking ? 700 : 400 }}>
                {u.name || u}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
