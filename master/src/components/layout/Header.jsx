import { useState, useEffect, useRef } from 'react'
import { useLanguage } from '../../context/LanguageContext.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { usePanels } from '@shared/components/Panels.jsx'
import { sfx } from '@shared/utils/sfxPlayer.js'
import ShareSessionModal from '../server/ShareSessionModal.jsx'
import AmbientSoundModal from '../audio/AmbientSoundModal.jsx'
import HandoutModal from '../campaign/HandoutModal.jsx'
import QuestLogModal from '../campaign/QuestLogModal.jsx'
import ScenePresentationModal from '../campaign/ScenePresentationModal.jsx'
import SessionRecap from '@client/master/metrics/SessionRecap.tsx'
import JournalModal from '../campaign/JournalModal.jsx'
import InitiativeDeckModal from '../combat/InitiativeDeckModal.jsx'
import GroupMovement from '@client/master/GroupMovement.tsx'
import AuraActivation from '@client/master/AuraActivation.tsx'
import BiomeModal from '../map/BiomeModal.jsx'
import ConditionManagerModal from '../combat/ConditionManagerModal.jsx'
import NpcSpotlightModal from '../dialogue/NpcSpotlightModal.jsx'
import { saveToStorage } from '@shared/utils/campaignStorage.js'
import { useServer } from '../../context/ServerContext.jsx'
import { db } from '@services/database.js'
import { exportCampaignFile, restoreCampaignFile } from '@client/master/campaignFile.ts'
import { dynamicMusic, MUSIC_MOODS } from '@shared/utils/ambientMusicSynth.js'
import SettingsModal from '@shared/components/SettingsModal.jsx'

export default function Header({ tabs, activeTab, onTabChange, serverOnline = false, onToggleTvMode, onOpenGenerator, onSlotReady, tableEntities = [], onUpdateTableEntity }) {
  const { t } = useLanguage()
  const [isMuted, setIsMuted] = useState(sfx.isMuted())
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [ambientModalOpen, setAmbientModalOpen] = useState(false)
  const [currentAmbientTheme, setCurrentAmbientTheme] = useState('none')
  const [handoutModalOpen, setHandoutModalOpen] = useState(false)
  const [questModalOpen, setQuestModalOpen] = useState(false)
  const [sceneModalOpen, setSceneModalOpen] = useState(false)
  const [recapModalOpen, setRecapModalOpen] = useState(false)
  const [journalModalOpen, setJournalModalOpen] = useState(false)
  const [initDeckModalOpen, setInitDeckModalOpen] = useState(false)
  const [groupMovementOpen, setGroupMovementOpen] = useState(false)
  const [auraModalOpen, setAuraModalOpen] = useState(false)
  const [biomeModalOpen, setBiomeModalOpen] = useState(false)
  const [conditionModalOpen, setConditionModalOpen] = useState(false)
  const [spotlightModalOpen, setSpotlightModalOpen] = useState(false)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [dynamicMusicMood, setDynamicMusicMood] = useState('off')
  const [menuOpen, setMenuOpen] = useState(false)
  const { setMapOnly } = usePanels()

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const [handouts, setHandouts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('vtt_campaign_handouts') || '[]')
    } catch { return [] }
  })

  const [quests, setQuests] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('vtt_campaign_quests') || '[]')
    } catch { return [] }
  })

  const { sessionCode, wsUrl, serverIps, broadcast } = useServer()

  useEffect(() => {
    saveToStorage('vtt_campaign_handouts', handouts)
  }, [handouts])

  useEffect(() => {
    saveToStorage('vtt_campaign_quests', quests)
  }, [quests])

  const questsRef = useRef(quests)
  useEffect(() => { questsRef.current = quests }, [quests])
  useEffect(() => {
    if (serverOnline && questsRef.current.length > 0) broadcast('quest_update', { quests: questsRef.current })
  }, [serverOnline, broadcast])

  const fileInputRef = useRef(null)

  const handleMuteToggle = () => {
    sfx.init()
    const next = sfx.toggleMute()
    setIsMuted(next)
  }

  const handleExportCampaign = async () => {
    try {
      await exportCampaignFile(db)
      sfx.init()
      sfx.play('turn_alert')
    } catch (err) {
      alert('Erro ao exportar campanha: ' + err.message)
    }
  }

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      await restoreCampaignFile(db, file)
    } catch (err) {
      alert('Não foi possível restaurar: ' + err.message)
    }
  }

  const handleMoodChange = (mood) => {
    setDynamicMusicMood(mood)
    dynamicMusic.setMood(mood)
    if (serverOnline && broadcast) {
      broadcast('ambient_music_change', { mood })
    }
  }

  const currentTab = tabs.find(tab => tab.id === activeTab)

  const menuGroups = [
    {
      title: 'Narrativa',
      items: [
        { label: 'Documentos e pistas', icon: 'pergaminho', run: () => setHandoutModalOpen(true) },
        { label: 'Quadro de missões', icon: 'alvo', run: () => setQuestModalOpen(true) },
        { label: 'Cenas ilustradas', icon: 'imagem', run: () => setSceneModalOpen(true) },
        { label: 'Fala de NPC', icon: 'conversa', run: () => setSpotlightModalOpen(true) },
        { label: 'Diário de campanha', icon: 'campanha', run: () => setJournalModalOpen(true) },
        { label: 'Resumo da sessão', icon: 'metricas', run: () => setRecapModalOpen(true) },
      ],
    },
    {
      title: 'Tática',
      items: [
        { label: 'Baralho de iniciativa', icon: 'camadas', run: () => setInitDeckModalOpen(true) },
        { label: 'Auras', icon: 'magia', run: () => setAuraModalOpen(true) },
        { label: 'Movimento do grupo', icon: 'passos', run: () => setGroupMovementOpen(true) },
        { label: 'Biomas e clima', icon: 'madeira', run: () => setBiomeModalOpen(true) },
        { label: 'Condições e efeitos', icon: 'ficha', run: () => setConditionModalOpen(true) },
        ...(onOpenGenerator ? [{ label: 'Gerar NPC', icon: 'bestiario', run: onOpenGenerator }] : []),
      ],
    },
    {
      title: 'Som',
      items: [
        { label: currentAmbientTheme !== 'none' ? 'Ambiência (tocando)' : 'Ambiência', icon: 'sinal', run: () => setAmbientModalOpen(true) },
        { label: isMuted ? 'Ligar efeitos sonoros' : 'Silenciar efeitos sonoros', icon: isMuted ? 'mudo' : 'som', run: handleMuteToggle, stay: true },
      ],
    },
    {
      title: 'Sessão',
      items: [
        ...(onToggleTvMode ? [{ label: 'Modo telão', icon: 'telao', run: onToggleTvMode }] : []),
        { label: 'Importar campanha', icon: 'subir', importFile: true },
        { label: 'Exportar campanha', icon: 'baixar', run: handleExportCampaign },
        { label: 'Configurações', icon: 'ajustes', run: () => setSettingsModalOpen(true) },
      ],
    },
  ]

  const runMenuItem = (item) => {
    if (item.importFile) fileInputRef.current?.click()
    else item.run()
    if (!item.stay) setMenuOpen(false)
  }

  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        accept=".coalizao,.json"
        onChange={handleImportFile}
        style={{ display: 'none' }}
      />
      <header className="header">
        <div className="plate">
          <button
            className="btn btn-ghost btn-icon"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={menuOpen}
            title="Menu"
          >
            <Glyph name="menu" size={24} />
          </button>
          <span className="header-title">{t(currentTab?.label) || 'Mapa'}</span>
          <div className="header-slot" ref={onSlotReady} />
        </div>

        <span className="header-spacer" />

        <div className="plate">
          <button
            className="btn btn-ghost icon-text"
            onClick={() => setShareModalOpen(true)}
            title="Compartilhar o código e o QR da sessão"
            aria-label="Convidar jogadores"
          >
            <Glyph name={serverOnline ? 'rede' : 'semRede'} size={20} color={serverOnline ? 'var(--hero)' : 'var(--color-danger)'} />
            <span className="label">Convidar</span>
          </button>
          {activeTab === 'mapa' && (
            <button className="btn btn-ghost icon-text" onClick={() => setMapOnly(true)} aria-label="Mostrar só o mapa">
              <Glyph name="ampliar" size={20} />
              <span className="label">Só o mapa</span>
            </button>
          )}
        </div>
      </header>

      {menuOpen && (
        <div className="drawer-shade" onClick={() => setMenuOpen(false)}>
          <nav className="drawer" aria-label="Menu principal" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Coalizão</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setMenuOpen(false)} aria-label="Fechar menu" autoFocus>
                <Glyph name="fechar" size={20} />
              </button>
            </div>

            <div className="drawer-pages">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  className={`drawer-tile ${activeTab === tab.id ? 'active' : ''}`}
                  aria-current={activeTab === tab.id ? 'page' : undefined}
                  onClick={() => { onTabChange(tab.id); setMenuOpen(false) }}
                >
                  <Glyph name={tab.icon} size={22} />
                  {t(tab.label)}
                </button>
              ))}
            </div>

            {menuGroups.map(group => (
              <details key={group.title}>
                <summary>{group.title}<Glyph name="abaixo" size={16} /></summary>
                {group.items.map(item => (
                  <button key={item.label} className="drawer-item" onClick={() => runMenuItem(item)}>
                    <Glyph name={item.icon} size={20} />
                    {item.label}
                  </button>
                ))}
                {group.title === 'Som' && (
                  <label className="drawer-field input-label">
                    Clima da música
                    <select
                      className="input select"
                      value={dynamicMusicMood}
                      onChange={e => handleMoodChange(e.target.value)}
                      style={{ marginLeft: 12 }}
                    >
                      {Object.values(MUSIC_MOODS).map(m => (
                        <option key={m.id} value={m.id}>{m.label || m.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </details>
            ))}
          </nav>
        </div>
      )}

      {settingsModalOpen && (
        <SettingsModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
        />
      )}

      {shareModalOpen && (
        <ShareSessionModal 
          onClose={() => setShareModalOpen(false)} 
          sessionCode={sessionCode}
          serverUrl={wsUrl || window.location.origin.replace(/^http/, 'ws')}
          serverIps={serverIps}
        />
      )}

      {ambientModalOpen && (
        <AmbientSoundModal
          isOpen={ambientModalOpen}
          onClose={() => setAmbientModalOpen(false)}
          currentTheme={currentAmbientTheme}
          onBroadcastTheme={(theme, vol) => {
            setCurrentAmbientTheme(theme)
            if (serverOnline && broadcast) {
              broadcast('ambient_change', { theme, volume: vol })
            }
          }}
        />
      )}

      {handoutModalOpen && (
        <HandoutModal
          isOpen={handoutModalOpen}
          onClose={() => setHandoutModalOpen(false)}
          handouts={handouts}
          onSaveHandouts={setHandouts}
          onRevealToPlayers={(handout) => {
            const { image, ...text } = handout
            return serverOnline && broadcast('handout_reveal', image ? handout : text)
          }}
        />
      )}

      {questModalOpen && (
        <QuestLogModal
          isOpen={questModalOpen}
          onClose={() => setQuestModalOpen(false)}
          quests={quests}
          onSaveQuests={setQuests}
          onBroadcastQuests={(updatedQuests) => {
            if (serverOnline && broadcast) {
              broadcast('quest_update', { quests: updatedQuests })
            }
          }}
        />
      )}

      {sceneModalOpen && (
        <ScenePresentationModal
          isOpen={sceneModalOpen}
          onClose={() => setSceneModalOpen(false)}
          onBroadcastScene={(scene) => {
            if (serverOnline && broadcast) {
              broadcast('scene_reveal', scene)
            }
          }}
        />
      )}

      {recapModalOpen && (
        <SessionRecap
          online={serverOnline}
          onClose={() => setRecapModalOpen(false)}
          onSend={text => broadcast('chat_message', { text, sender: 'Mestre' })}
        />
      )}

      {journalModalOpen && (
        <JournalModal
          isOpen={journalModalOpen}
          onClose={() => setJournalModalOpen(false)}
        />
      )}

      {initDeckModalOpen && (
        <InitiativeDeckModal
          isOpen={initDeckModalOpen}
          onClose={() => setInitDeckModalOpen(false)}
          onBroadcastRoundCards={(summary) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text: summary, sender: 'Mestre' })
            }
          }}
        />
      )}

      {groupMovementOpen && (
        <GroupMovement
          entities={tableEntities}
          onClose={() => setGroupMovementOpen(false)}
          onAnnounce={(summary) => {
            if (serverOnline && broadcast) broadcast('chat_message', { text: summary, sender: 'Mestre' })
          }}
        />
      )}

      {auraModalOpen && (
        <AuraActivation
          entities={tableEntities}
          onClose={() => setAuraModalOpen(false)}
          onUpdateEntity={onUpdateTableEntity}
          onAnnounce={(summary) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text: summary, sender: 'Mestre' })
            }
          }}
        />
      )}

      {biomeModalOpen && (
        <BiomeModal
          isOpen={biomeModalOpen}
          onClose={() => setBiomeModalOpen(false)}
          onSelectBiome={(biome, summary) => {
            if (serverOnline && broadcast) {
              broadcast('weather_change', { weather: biome.weather })
              broadcast('chat_message', { text: summary, sender: 'Narrador' })
            }
          }}
        />
      )}

      {conditionModalOpen && (
        <ConditionManagerModal
          onClose={() => setConditionModalOpen(false)}
          entities={tableEntities}
          onUpdateEntity={onUpdateTableEntity}
          onAnnounce={(summary) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text: summary, sender: 'Mestre' })
            }
          }}
        />
      )}

      {spotlightModalOpen && (
        <NpcSpotlightModal
          isOpen={spotlightModalOpen}
          onClose={() => setSpotlightModalOpen(false)}
          onBroadcastDialogue={(payload) => {
            if (serverOnline && broadcast) {
              broadcast('npc_dialogue', payload)
            }
            window.dispatchEvent(new CustomEvent('vtt:npc_dialogue', { detail: payload }))
          }}
        />
      )}
    </>
  )
}
