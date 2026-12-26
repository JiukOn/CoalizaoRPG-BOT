/* DiceThrowOverlay.jsx — 3D animated dice throw projection overlay */
import { useEffect, useState } from 'react'
import { Sparkles } from '@shared/icons/index.jsx'

/** @param {any} props */
export default function DiceThrowOverlay({
  diceType = '1d20',
  result = 20,
  raw = [20],
  onFinish = null,
  duration = 900,
}) {
  const [phase, setPhase] = useState('rolling') // 'rolling' -> 'landed' -> 'fading'
  const isD4 = diceType.includes('d4')

  useEffect(() => {
    const timer1 = setTimeout(() => setPhase('landed'), duration * 0.65)
    const timer2 = setTimeout(() => setPhase('fading'), duration)
    const timer3 = setTimeout(() => onFinish && onFinish(), duration + 200)

    return () => {
      clearTimeout(timer1)
      clearTimeout(timer2)
      clearTimeout(timer3)
    }
  }, [duration, onFinish])

  const isCrit = result === 20 || result === 4
  const isDisaster = result === 1

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      pointerEvents: 'none',
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(circle, rgba(0, 0, 0, 0.4) 0%, rgba(0, 0, 0, 0.1) 70%, transparent 100%)',
      opacity: phase === 'fading' ? 0 : 1,
      transition: 'opacity 0.25s ease',
    }}>
      <style>{`
        @keyframes diceTumble {
          0% { transform: scale(0.2) rotateX(0deg) rotateY(0deg) translateY(200px); }
          50% { transform: scale(1.3) rotateX(720deg) rotateY(540deg) translateY(-80px); }
          80% { transform: scale(0.9) rotateX(1080deg) rotateY(900deg) translateY(20px); }
          100% { transform: scale(1) rotateX(1440deg) rotateY(1080deg) translateY(0); }
        }
        @keyframes dicePop {
          0% { transform: scale(1); }
          40% { transform: scale(1.35); filter: drop-shadow(0 0 25px rgba(220, 183, 101, 0.9)); }
          100% { transform: scale(1.1); filter: drop-shadow(0 0 12px rgba(220, 183, 101, 0.6)); }
        }
      `}</style>

      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        animation: phase === 'rolling' ? `diceTumble ${duration * 0.65}ms cubic-bezier(0.25, 1, 0.5, 1) forwards` : 'dicePop 0.3s ease forwards',
      }}>
        {/* Dice Shape */}
        <div style={{
          width: isD4 ? 80 : 90,
          height: isD4 ? 80 : 100,
          clipPath: isD4 ? 'none' : 'var(--hexagon)',
          background: isCrit
            ? 'linear-gradient(135deg, #dcb765 0%, #9bbf74 100%)'
            : isDisaster
            ? 'linear-gradient(135deg, #e4573d 0%, #8d2f20 100%)'
            : 'linear-gradient(135deg, #443640 0%, #241a20 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: isCrit
            ? '0 0 30px #dcb765'
            : isDisaster
            ? '0 0 30px #e4573d'
            : 'none',
          transform: isD4 ? 'rotate(45deg)' : 'none',
        }}>
          <span style={{
            fontSize: '2.4rem',
            fontWeight: 900,
            fontFamily: 'var(--font-heading)',
            color: '#FFFFFF',
            textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)',
            transform: isD4 ? 'rotate(-45deg)' : 'none',
          }}>
            {phase === 'rolling' ? (raw[0] || '?') : result}
          </span>
        </div>

        {/* Dice Type Label */}
        {phase === 'landed' && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(0, 0, 0, 0.85)',
            border: `1px solid ${isCrit ? '#dcb765' : isDisaster ? '#e4573d' : 'var(--accent-primary)'}`,
            padding: '4px 12px',
            borderRadius: 2,
            color: isCrit ? '#dcb765' : isDisaster ? '#e4573d' : '#FFF',
            fontSize: '0.85rem',
            fontWeight: 700,
          }}>
            {isCrit && <Sparkles size={14} />}
            <span>{diceType.toUpperCase()} deu {result} {isCrit ? 'crítico!' : isDisaster ? 'desastre!' : ''}</span>
          </div>
        )}
      </div>
    </div>
  )
}
