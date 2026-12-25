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
import RumorsModal from '../generators/RumorsModal.jsx'
import SessionRecapModal from '../campaign/SessionRecapModal.jsx'
import JournalModal from '../campaign/JournalModal.jsx'
import InitiativeDeckModal from '../combat/InitiativeDeckModal.jsx'
import InjuryModal from '../combat/InjuryModal.jsx'
import AuraEmitterModal from '../combat/AuraEmitterModal.jsx'
import BiomeModal from '../map/BiomeModal.jsx'
import ConditionManagerModal from '../combat/ConditionManagerModal.jsx'
import NpcSpotlightModal from '../dialogue/NpcSpotlightModal.jsx'
import { useServer } from '../../context/ServerContext.jsx'
import { db } from '@services/database.js'
import { createCampaignPackage, downloadCampaignPackage, validateCampaignPackage, restoreCampaignPackage } from '@shared/utils/campaignPackage.js'
import { dynamicMusic, MUSIC_MOODS } from '@shared/utils/ambientMusicSynth.js'
import SettingsModal from '@shared/components/SettingsModal.jsx'

export default function Header({ tabs, activeTab, onTabChange, serverOnline = false, onToggleTvMode, onOpenGenerator, onSlotReady }) {
  const { t } = useLanguage()
  const [isMuted, setIsMuted] = useState(sfx.isMuted())
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [ambientModalOpen, setAmbientModalOpen] = useState(false)
  const [currentAmbientTheme, setCurrentAmbientTheme] = useState('none')
  const [handoutModalOpen, setHandoutModalOpen] = useState(false)
  const [questModalOpen, setQuestModalOpen] = useState(false)
  const [sceneModalOpen, setSceneModalOpen] = useState(false)
  const [rumorsModalOpen, setRumorsModalOpen] = useState(false)
  const [recapModalOpen, setRecapModalOpen] = useState(false)
  const [journalModalOpen, setJournalModalOpen] = useState(false)
  const [initDeckModalOpen, setInitDeckModalOpen] = useState(false)
  const [injuryModalOpen, setInjuryModalOpen] = useState(false)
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
    try {
      localStorage.setItem('vtt_campaign_handouts', JSON.stringify(handouts))
    } catch { /* ignore */ }
  }, [handouts])

  useEffect(() => {
    try {
      localStorage.setItem('vtt_campaign_quests', JSON.stringify(quests))
    } catch { /* ignore */ }
  }, [quests])

  const fileInputRef = useRef(null)

  const handleMuteToggle = () => {
    sfx.init()
    const next = sfx.toggleMute()
    setIsMuted(next)
  }

  const handleExportCampaign = async () => {
    try {
      const maps = await db.maps.toArray()
      const characters = await db.characters.toArray()
      const creatures = await db.creatures.toArray()
      const pkg = createCampaignPackage({ maps, characters, creatures, campaignName: 'Campanha Coalizão' })
      downloadCampaignPackage(pkg)
      sfx.init()
      sfx.play('turn_alert')
    } catch (err) {
      alert('Erro ao exportar campanha: ' + err.message)
    }
  }

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const pkg = JSON.parse(reader.result)
        const validation = validateCampaignPackage(pkg)
        if (!validation.valid) {
          alert('Erro no arquivo: ' + validation.error)
          return
        }
        const { summary } = validation
        const confirmMsg = `Deseja restaurar esta campanha?\n\n• Mapas: ${summary.mapsCount}\n• Heróis: ${summary.charactersCount}\n• Criaturas: ${summary.creaturesCount}\n• Missões: ${summary.questsCount}\n• Documentos: ${summary.handoutsCount}\n• Cenários: ${summary.scenesCount}\n\nAviso: Seus dados atuais serão atualizados.`
        if (window.confirm(confirmMsg)) {
          await restoreCampaignPackage(pkg, db)
          sfx.init()
          sfx.play('turn_alert')
          alert('Campanha importada com sucesso! A página será recarregada.')
          window.location.reload()
        }
      } catch (err) {
        alert('Falha ao importar pacote: ' + err.message)
      }
    }
    reader.readAsText(file)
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
        { label: 'Rumores de taverna', icon: 'caneca', run: () => setRumorsModalOpen(true) },
        { label: 'Diário de campanha', icon: 'campanha', run: () => setJournalModalOpen(true) },
        { label: 'Resumo da sessão', icon: 'metricas', run: () => setRecapModalOpen(true) },
      ],
    },
    {
      title: 'Tática',
      items: [
        { label: 'Baralho de iniciativa', icon: 'camadas', run: () => setInitDeckModalOpen(true) },
        { label: 'Sequelas de combate', icon: 'sangue', run: () => setInjuryModalOpen(true) },
        { label: 'Auras', icon: 'magia', run: () => setAuraModalOpen(true) },
        { label: 'Biomas e clima', icon: 'madeira', run: () => setBiomeModalOpen(true) },
        { label: 'Condições e efeitos', icon: 'ficha', run: () => setConditionModalOpen(true) },
        ...(onOpenGenerator ? [{ label: 'Gerar NPC ou criatura', icon: 'bestiario', run: onOpenGenerator }] : []),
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
            if (serverOnline && broadcast) {
              broadcast('handout_reveal', handout)
            }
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

      {rumorsModalOpen && (
        <RumorsModal
          isOpen={rumorsModalOpen}
          onClose={() => setRumorsModalOpen(false)}
          onBroadcastMessage={(text) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text, sender: 'Narrador' })
            }
          }}
        />
      )}

      {recapModalOpen && (
        <SessionRecapModal
          isOpen={recapModalOpen}
          onClose={() => setRecapModalOpen(false)}
          onBroadcastRecap={(report) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text: report, sender: 'Mestre' })
            }
          }}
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

      {injuryModalOpen && (
        <InjuryModal
          isOpen={injuryModalOpen}
          onClose={() => setInjuryModalOpen(false)}
          onApplyInjury={(summary) => {
            if (serverOnline && broadcast) {
              broadcast('chat_message', { text: summary, sender: 'Mestre' })
            }
          }}
        />
      )}

      {auraModalOpen && (
        <AuraEmitterModal
          isOpen={auraModalOpen}
          onClose={() => setAuraModalOpen(false)}
          onBroadcastAura={(summary) => {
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
          isOpen={conditionModalOpen}
          onClose={() => setConditionModalOpen(false)}
          onBroadcastCondition={(summary) => {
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
