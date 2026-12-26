/* RollCard.jsx — Rich visual card for dice rolls, attacks, and 1-click damage application */
import { useState } from 'react'
import Portrait from './Portrait.jsx'
import { Dices, Swords, Sparkles, Skull, Check, Flame } from '@shared/icons/index.jsx'

const CLASSIFICATION_THEMES = {
  critical: {
    bg: 'linear-gradient(135deg, rgba(155, 191, 116, 0.2) 0%, rgba(220, 183, 101, 0.25) 100%)',
    border: '#dcb765',
    badgeBg: '#dcb765',
    badgeText: '#000',
    glow: '0 0 16px rgba(220, 183, 101, 0.4)',
    icon: Sparkles,
  },
  good: {
    bg: 'rgba(155, 191, 116, 0.12)',
    border: '#9bbf74',
    badgeBg: '#9bbf74',
    badgeText: '#000',
    glow: '0 0 8px rgba(155, 191, 116, 0.25)',
    icon: Check,
  },
  neutral: {
    bg: 'rgba(220, 183, 101, 0.08)',
    border: '#dcb765',
    badgeBg: '#dcb765',
    badgeText: '#000',
    glow: 'none',
    icon: Dices,
  },
  bad: {
    bg: 'rgba(228, 87, 61, 0.1)',
    border: '#e4573d',
    badgeBg: '#e4573d',
    badgeText: '#000',
    glow: 'none',
    icon: Swords,
  },
  disaster: {
    bg: 'linear-gradient(135deg, rgba(228, 87, 61, 0.25) 0%, rgba(0, 0, 0, 0.4) 100%)',
    border: '#e4573d',
    badgeBg: '#e4573d',
    badgeText: '#FFF',
    glow: '0 0 16px rgba(228, 87, 61, 0.4)',
    icon: Skull,
  },
}

/** @param {any} props */
export default function RollCard({
  rollerName = 'Jogador',
  avatar = null,
  diceType = '1d20',
  result = 0,
  raw = [],
  modifier = 0,
  classification = null,
  targetName = null,
  targetId = null,
  onApplyDamage = null,
  time = '',
  note = '',
}) {
  const [applied, setApplied] = useState(false)
  const classKey = classification?.type || 'neutral'
  const theme = CLASSIFICATION_THEMES[classKey] || CLASSIFICATION_THEMES.neutral
  const IconComp = theme.icon

  const handleDamageClick = () => {
    if (applied || !onApplyDamage) return
    onApplyDamage(targetId, result, targetName)
    setApplied(true)
  }

  return (
    <div style={{
      background: theme.bg,
      border: `1px solid ${theme.border}`,
      borderRadius: 2,
      padding: '10px 14px',
      margin: '6px 0',
      boxShadow: theme.glow,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Header: Roller info + Timestamp */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 26, height: 26, clipPath: 'var(--hexagon)',
            background: 'var(--hero)',
            color: '#241a20', fontSize: '0.82rem', fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            overflow: 'hidden',
          }}>
            <Portrait src={avatar} name={rollerName} />
          </div>
          <span style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
            {rollerName}
          </span>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {diceType}
          </span>
        </div>
        {time && (
          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            {time}
          </span>
        )}
      </div>

      {/* Main Result Body */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
        {/* Formula details */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {raw.length > 0 && (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Dado: <strong style={{ color: 'var(--text-primary)' }}>[{raw.join(', ')}]</strong>
              {modifier !== 0 && (
                <span> {modifier > 0 ? `+ ${modifier}` : `- ${Math.abs(modifier)}`}</span>
              )}
            </span>
          )}
          {note && (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              {note}
            </span>
          )}
        </div>

        {/* Large Total Result + Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            fontFamily: 'var(--font-mono)',
            color: theme.border,
            textShadow: `0 0 10px ${theme.border}55`,
          }}>
            {result}
          </div>

          {classification?.label && (
            <div style={{
              background: theme.badgeBg,
              color: theme.badgeText,
              padding: '3px 8px',
              borderRadius: 2,
              fontSize: '0.82rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              boxShadow: '0 2px 6px rgba(0, 0, 0, 0.2)',
            }}>
              <IconComp size={12} />
              {classification.label}
            </div>
          )}
        </div>
      </div>

      {/* 1-Click Combat Action Button */}
      {targetName && onApplyDamage && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid rgba(255, 255, 255, 0.1)',
          paddingTop: 8,
          marginTop: 2,
        }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Alvo: <strong style={{ color: '#e4573d' }}>{targetName}</strong>
          </span>
          <button
            onClick={handleDamageClick}
            disabled={applied}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              borderRadius: 2,
              border: 'none',
              background: applied ? 'rgba(255, 255, 255, 0.1)' : 'var(--color-danger, #e4573d)',
              color: applied ? 'var(--text-muted)' : '#FFF',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: applied ? 'default' : 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <Flame size={12} />
            {applied ? 'Dano Aplicado' : `Aplicar ${result} de Dano`}
          </button>
        </div>
      )}
    </div>
  )
}
