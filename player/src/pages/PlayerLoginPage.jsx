import { useState, useEffect } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { findServer, socketUrl } from '@client/serverAddress.ts'

const pageServer = findServer(window.location)

export default function PlayerLoginPage({ onConnect }) {
  // Step 1: Server Info
  const [campaignCode, setCampaignCode] = useState('')
  const [connecting,   setConnecting]   = useState(false)
  const [error,        setError]        = useState('')

  // URL State
  const [hasInvite, setHasInvite] = useState(false)

  // Mode: 'local' = LAN/VPN direct, 'relay' = online relay server, 'custom' = custom
  const [mode,        setMode]        = useState('local')
  const [hostAddress, setHostAddress] = useState(pageServer.host)
  const [serverPort,  setServerPort]  = useState(pageServer.port)
  const [relayUrl,    setRelayUrl]    = useState('')
  const [customServerUrl, setCustomServerUrl] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  // Step 2: Character Selection & Password
  const [step, setStep] = useState(1) // 1: Server, 2: Character Selection
  const [availableCharacters, setAvailableCharacters] = useState([])
  const [playerName, setPlayerName] = useState('')
  const [selectedCharacterId, setSelectedCharacterId] = useState('')
  const [characterPassword, setCharacterPassword] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search || window.location.hash.split('?')[1] || '')
    const codeParam = params.get('code') || params.get('room')
    const nameParam = params.get('name')
    const serverParam = params.get('server')

    let effectiveCode = ''
    let effectiveServer = ''

    if (codeParam) {
      effectiveCode = codeParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
      setCampaignCode(effectiveCode)
      setHasInvite(true)
    }
    if (nameParam) {
      setPlayerName(nameParam)
    }
    if (serverParam) {
      effectiveServer = serverParam
      setCustomServerUrl(serverParam)
      setMode('custom')
      setShowAdvanced(true)
    }

    // Auto-connect if code is provided via URL
    if (effectiveCode && effectiveCode.length === 6) {
      const targetWs = effectiveServer || socketUrl(pageServer)
      setConnecting(true)
      const ws = new WebSocket(targetWs)
      const timeout = setTimeout(() => {
        try { ws.close() } catch { /* ignore */ }
        setConnecting(false)
      }, 6000)

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'get_characters', campaignCode: effectiveCode }))
      }
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data)
          if (msg.type === 'character_list') {
            clearTimeout(timeout)
            ws.close()
            const normalized = (msg.characters || []).map(c => {
              if (typeof c === 'string') return { id: c, name: c, hasPassword: false }
              return c
            })
            setAvailableCharacters(normalized)
            if (normalized.length > 0) {
              setPlayerName(nameParam || normalized[0].name)
              setSelectedCharacterId(normalized[0].id || '')
            }
            setStep(2)
            setConnecting(false)
          }
        } catch {
          clearTimeout(timeout)
          setConnecting(false)
        }
      }
      ws.onerror = () => {
        clearTimeout(timeout)
        setConnecting(false)
      }
    }
  }, [])

  function handleCodeInput(e) {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    setCampaignCode(val)
  }

  function buildWsUrl() {
    if (mode === 'custom' && customServerUrl.trim()) {
      return customServerUrl.trim()
    }
    if (mode === 'relay') {
      return relayUrl.trim()
    }
    return socketUrl({ ...pageServer, host: hostAddress.trim(), port: serverPort.trim() })
  }

  // Phase 1: Connect to server to fetch available characters
  async function handleFetchCharacters(e) {
    e.preventDefault()
    setError('')

    if (campaignCode.length !== 6) { setError('O código da campanha deve ter 6 caracteres.'); return }

    if (mode === 'custom') {
      if (!customServerUrl.trim()) { setError('Informe a URL customizada do servidor.'); return }
      if (!/^wss?:\/\/.+/.test(customServerUrl.trim())) { setError('URL customizada inválida. Use o formato wss://... ou ws://...'); return }
    } else if (mode === 'relay') {
      if (!relayUrl.trim()) { setError('Informe a URL do relay (ex: wss://meu-relay.railway.app).'); return }
      if (!/^wss?:\/\/.+/.test(relayUrl.trim())) { setError('URL do relay inválida. Use o formato wss://... ou ws://...'); return }
    } else {
      if (!hostAddress.trim()) { setError('Informe o endereço do servidor.'); return }
    }

    const wsUrl = buildWsUrl()
    setConnecting(true)

    try {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl)
        const timeout = setTimeout(() => {
          ws.close()
          reject(new Error('Tempo limite de conexão atingido.'))
        }, 8000)

        ws.onopen = () => {
          ws.send(JSON.stringify({
            type: 'get_characters',
            campaignCode,
          }))
        }

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data)
            if (msg.type === 'pong') return
            clearTimeout(timeout)
            
            if (msg.type === 'character_list') {
              ws.close() // Close the temporary connection
              resolve(msg.characters)
            } else if (msg.type === 'error') {
              ws.close()
              reject(new Error(msg.message || 'Erro ao conectar.'))
            }
          } catch {
            ws.close()
            reject(new Error('Resposta inválida do servidor.'))
          }
        }

        ws.onerror = () => {
          clearTimeout(timeout)
          reject(new Error(
            mode === 'relay' || mode === 'custom'
              ? 'Não foi possível conectar ao servidor remoto. Verifique a URL e se o servidor está online.'
              : 'Não foi possível conectar. Verifique o endereço e se o servidor está rodando.'
          ))
        }
      }).then((chars) => {
        const normalized = (chars || []).map(c => {
          if (typeof c === 'string') return { id: c, name: c, hasPassword: false }
          return c
        })
        setAvailableCharacters(normalized)
        if (normalized.length > 0) {
          setPlayerName(normalized[0].name)
          setSelectedCharacterId(normalized[0].id || '')
        }
        setStep(2)
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setConnecting(false)
    }
  }

  // Find currently selected character object
  const activeChar = availableCharacters.find(c =>
    (selectedCharacterId && String(c.id) === String(selectedCharacterId)) ||
    c.name === playerName
  )

  // Phase 2: Actual Join
  async function handleJoin(e) {
    e.preventDefault()
    setError('')

    if (!playerName.trim()) { setError('Selecione ou informe um personagem.'); return }

    if (activeChar?.hasPassword && !characterPassword.trim()) {
      setError('Este personagem é protegido por senha. Informe a senha/PIN para continuar.')
      return
    }

    const wsUrl = buildWsUrl()
    setConnecting(true)

    try {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl)
        const timeout = setTimeout(() => {
          ws.close()
          reject(new Error('Tempo limite de conexão atingido.'))
        }, 10000)

        ws.onopen = () => {
          ws.send(JSON.stringify({
            type: 'join',
            playerName: playerName.trim(),
            campaignCode,
            characterId: selectedCharacterId || undefined,
            characterPassword: characterPassword.trim() || undefined,
          }))
        }

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data)
            if (msg.type === 'pong') return
            clearTimeout(timeout)
            if (msg.type === 'welcome') {
              resolve({ ws, msg })
            } else if (msg.type === 'error') {
              ws.close()
              reject(new Error(msg.message || 'Erro ao entrar na sessão.'))
            }
          } catch {
            reject(new Error('Resposta inválida do servidor.'))
          }
        }

        ws.onerror = () => {
          clearTimeout(timeout)
          reject(new Error('A conexão falhou. O servidor pode ter caído.'))
        }
      }).then(({ ws, msg }) => {
        onConnect({
          ws,
          wsUrl,
          playerId:    msg.playerId,
          playerName:  playerName.trim(),
          characterId: msg.characterId ?? (selectedCharacterId || activeChar?.id || null),
          characterPassword: characterPassword.trim(),
          resumeToken: msg.resumeToken,
          campaignCode,
          gameState:   msg.gameState  || null,
          mapState:    msg.mapState   || null,
          quests:      msg.quests     || [],
          notes:       msg.notes      || '',
        })
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setConnecting(false)
    }
  }

  const errorNotice = error && (
    <div className="notice" role="alert">
      <Glyph name="alerta" size={18} /> {error}
    </div>
  )

  return (
    <main className="gate">
      <div className={`gate-inner ${step === 1 ? 'narrow' : ''}`}>
        <header className="gate-title">
          <Glyph name="d20" size={64} color="var(--enemy)" />
          <div>
            <h1>Coalizão</h1>
            <p>{step === 1 ? 'A mesa está posta. Só falta você.' : 'Quem senta à mesa hoje?'}</p>
          </div>
        </header>

        {step === 1 ? (
          <form className="plate gate-card" onSubmit={handleFetchCharacters}>
            <label>
              <span className="input-label">Código da campanha</span>
              <input
                className="input"
                value={campaignCode}
                onChange={handleCodeInput}
                placeholder="GH4K9X"
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                style={{ fontSize: '1.8rem', letterSpacing: '0.2em', textAlign: 'center', fontWeight: 700 }}
              />
              {hasInvite && <span className="text-muted">Veio pelo convite do Mestre.</span>}
            </label>

            <div className="segmented" role="group" aria-label="Tipo de conexão">
              <button type="button" className={mode === 'local' ? 'is-on' : ''} aria-pressed={mode === 'local'} onClick={() => { setMode('local'); setError('') }}>
                Mesma rede
              </button>
              <button type="button" className={mode === 'relay' ? 'is-on' : ''} aria-pressed={mode === 'relay'} onClick={() => { setMode('relay'); setError('') }}>
                Pela internet
              </button>
            </div>

            {mode === 'relay' && (
              <label>
                <span className="input-label">Endereço da sala</span>
                <input className="input" type="url" value={relayUrl} onChange={e => setRelayUrl(e.target.value)} placeholder="wss://meu-relay.railway.app" />
                <span className="text-muted">O Mestre tem esse endereço.</span>
              </label>
            )}

            {mode === 'local' && (
              <div style={{ display: 'flex', gap: 10 }}>
                <label style={{ flex: 1, minWidth: 0 }}>
                  <span className="input-label">Endereço do Mestre</span>
                  <input className="input" value={hostAddress} onChange={e => setHostAddress(e.target.value)} placeholder="192.168.0.10" />
                </label>
                <label style={{ width: 92 }}>
                  <span className="input-label">Porta</span>
                  <input className="input" type="number" value={serverPort} onChange={e => setServerPort(e.target.value)} min={1024} max={65535} />
                </label>
              </div>
            )}

            <div>
              <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showAdvanced} onClick={() => setShowAdvanced(!showAdvanced)}>
                <Glyph name={showAdvanced ? 'acima' : 'abaixo'} size={14} /> Usar outro servidor
              </button>
              {showAdvanced && (
                <label style={{ display: 'block', marginTop: 8 }}>
                  <span className="input-label">Endereço do servidor</span>
                  <input
                    className="input"
                    value={customServerUrl}
                    onChange={e => {
                      setCustomServerUrl(e.target.value)
                      setMode(e.target.value ? 'custom' : 'local')
                    }}
                    placeholder="ws://meuservidor.com:4000"
                  />
                </label>
              )}
            </div>

            {errorNotice}
            <button type="submit" className="btn btn-primary btn-lg" disabled={connecting}>
              {connecting ? 'Procurando a mesa...' : 'Encontrar a mesa'}
            </button>
          </form>
        ) : (
          <form className="plate gate-card" onSubmit={handleJoin}>
            {availableCharacters.length > 0 ? (
              <div className="hero-grid" role="group" aria-label="Escolha seu herói">
                {availableCharacters.map(char => {
                  const chosen = selectedCharacterId ? String(selectedCharacterId) === String(char.id) : playerName === char.name
                  return (
                    <button
                      key={char.id || char.name}
                      type="button"
                      className="hero-choice"
                      aria-pressed={chosen}
                      onClick={() => {
                        setPlayerName(char.name)
                        setSelectedCharacterId(char.id || '')
                        setCharacterPassword('')
                        setError('')
                      }}
                    >
                      <EntityMark entity={{ ...char, entityType: 'hero' }} size={74} />
                      <strong>{char.name}</strong>
                      <small>Nível {char.level || 1}</small>
                      {char.hasPassword && <Glyph name="cadeado" size={16} />}
                    </button>
                  )
                })}
              </div>
            ) : (
              <label>
                <span className="input-label">Nome do seu herói</span>
                <input className="input" value={playerName} onChange={e => setPlayerName(e.target.value)} autoFocus maxLength={40} />
              </label>
            )}

            {activeChar?.hasPassword && (
              <label>
                <span className="input-label">Senha de {activeChar.name}</span>
                <input className="input" type="password" value={characterPassword} onChange={e => setCharacterPassword(e.target.value)} autoFocus />
              </label>
            )}

            {errorNotice}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-secondary btn-lg" disabled={connecting} onClick={() => { setStep(1); setCharacterPassword(''); setError('') }}>
                Voltar
              </button>
              <button type="submit" className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={connecting}>
                {connecting ? 'Entrando...' : 'Entrar na mesa'}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
