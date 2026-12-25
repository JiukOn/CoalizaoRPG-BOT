/* MasterChatWidget.jsx — Master Chat & Communications console with whisper and dice support */
import RichText from '@shared/components/RichText.jsx'
import { useState, useEffect, useRef } from 'react'
import { Send, Trash2 } from '@shared/icons/index.jsx'
import { useServer } from '../../context/ServerContext.jsx'
import { parseChatDiceCommand, formatDiceResult } from '@shared/utils/chatParser.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

export default function MasterChatWidget() {
  const { broadcast, players = [], serverOnline } = useServer()
  const [messages, setMessages] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('vtt_master_chat') || '[]')
    } catch {
      return []
    }
  })
  const [inputText, setInputText] = useState('')
  const [whisperTarget, setWhisperTarget] = useState('all') // 'all' | playerName
  const chatEndRef = useRef(null)

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('vtt_master_chat', JSON.stringify(messages.slice(-100)))
    } catch { /* ignore */ }
  }, [messages])

  // Scroll to bottom on new message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Listen for incoming messages from ServerContext custom events
  useEffect(() => {
    const handleIncoming = (e) => {
      const msg = e.detail
      if (!msg) return
      const isRoll = msg.type === 'dice_roll' || msg.type === 'player_dice'
      const isChat = msg.type === 'chat_message'

      if (isChat) {
        const sender = msg.sender || msg.from || 'Jogador'
        if (sender === 'Mestre') return // Already added locally on send
        setMessages(prev => [...prev, {
          id: Date.now() + Math.random(),
          sender,
          text: msg.text || '',
          isWhisper: msg.isWhisper || false,
          target: msg.target || null,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          type: 'chat',
        }])
      } else if (isRoll) {
        setMessages(prev => [...prev, {
          id: Date.now() + Math.random(),
          sender: msg.from || msg.data?.playerName || msg.data?.author || 'Jogador',
          text: `Rolou ${msg.data?.diceType || 'd20'}: ${msg.data?.result || '?'}${msg.data?.advantage ? ' (vantagem)' : ''}`,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          type: 'roll',
          result: msg.data?.result,
        }])
      }
    }

    window.addEventListener('vtp:chat_message', handleIncoming)
    window.addEventListener('vtp:dice_roll', handleIncoming)
    return () => {
      window.removeEventListener('vtp:chat_message', handleIncoming)
      window.removeEventListener('vtp:dice_roll', handleIncoming)
    }
  }, [])

  const handleSend = (e) => {
    e?.preventDefault()
    const trimmed = inputText.trim()
    if (!trimmed) return

    // 1. Check for dice roll command (/r 1d20, /roll 1d4, etc.)
    const parsedDice = parseChatDiceCommand(trimmed)
    if (parsedDice) {
      sfx.play('dice_roll')
      const formatted = formatDiceResult(parsedDice)
      const rollMsg = {
        id: Date.now() + Math.random(),
        sender: 'Mestre',
        text: `${formatted.fullText}`,
        time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        type: 'roll',
      }
      setMessages(prev => [...prev, rollMsg])
      if (serverOnline) {
        broadcast('chat_message', {
          sender: 'Mestre',
          text: `${formatted.fullText}`,
          timestamp: new Date().toISOString(),
        })
      }
      setInputText('')
      return
    }

    // 2. Regular message or whisper
    const isWhisper = whisperTarget !== 'all' || trimmed.startsWith('/w ') || trimmed.startsWith('/whisper ')
    let cleanText = trimmed
    let target = whisperTarget !== 'all' ? whisperTarget : null

    if (trimmed.startsWith('/w ') || trimmed.startsWith('/whisper ')) {
      const parts = trimmed.split(' ')
      target = parts[1]
      cleanText = parts.slice(2).join(' ')
    }

    const newMsg = {
      id: Date.now() + Math.random(),
      sender: 'Mestre',
      text: cleanText,
      isWhisper,
      target,
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      type: 'chat',
    }

    setMessages(prev => [...prev, newMsg])

    if (serverOnline) {
      broadcast('chat_message', {
        sender: 'Mestre',
        text: cleanText,
        isWhisper,
        target,
        timestamp: new Date().toISOString(),
      })
    }

    setInputText('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <select
          className="input select"
          style={{ flex: 1 }}
          aria-label="Para quem"
          value={whisperTarget}
          onChange={e => setWhisperTarget(e.target.value)}
        >
          <option value="all">Para todos</option>
          {players.map(p => (
            <option key={p.name} value={p.name}>Sussurrar para {p.name}</option>
          ))}
        </select>
        <button className="btn btn-ghost btn-icon" onClick={() => setMessages([])} title="Limpar mensagens" aria-label="Limpar mensagens">
          <Trash2 size={18} />
        </button>
      </div>

      {/* Messages list */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        fontSize: '0.95rem',
      }}>
        {messages.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0', fontSize: '0.82rem' }}>
            Ninguém falou nada ainda.<br />
            Escreva abaixo ou role com <code>/r 1d20+2</code>.
          </div>
        ) : (
          messages.map(m => (
            <div
              key={m.id}
              style={{
                padding: '4px 8px',
                borderRadius: 2,
                background: m.isWhisper ? 'rgba(185, 139, 166, 0.12)' : m.type === 'roll' ? 'rgba(220, 183, 101, 0.1)' : 'var(--bg-tertiary)',
                borderLeft: `3px solid ${m.isWhisper ? '#b98ba6' : m.type === 'roll' ? '#dcb765' : m.sender === 'Mestre' ? 'var(--accent-primary)' : '#7cc2ab'}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                <span style={{
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  color: m.sender === 'Mestre' ? 'var(--accent-primary)' : '#7cc2ab',
                }}>
                  {m.sender}
                  {m.target && <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> para {m.target}</span>}
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{m.time}</span>
              </div>
              <div style={{ color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                <RichText text={m.text} />
              </div>
            </div>
          ))
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          placeholder={whisperTarget === 'all' ? 'Escreva ou role com /r 1d20' : `Sussurrar para ${whisperTarget}...`}
          value={inputText}
          onChange={e => setInputText(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-icon" title="Enviar" aria-label="Enviar">
          <Send size={18} />
        </button>
      </form>
    </div>
  )
}
