import { useRef, useState } from 'react'
import DialogLayer from '@shared/components/DialogLayer.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { db } from '@services/database.js'
import { ambientSynth } from '@shared/utils/ambientSynth.js'
import { dynamicMusic, MUSIC_MOODS } from '@shared/utils/ambientMusicSynth.js'
import { sfx } from '@shared/utils/sfxPlayer.js'
import { playSound } from '../sound.ts'
import { exportCampaignFile, restoreCampaignFile } from './campaignFile.ts'
import { useServer } from './connection/useServer.ts'
import { TABS, type TabId } from './tabs.ts'
import type { Tool } from './ToolWindow.tsx'

interface Props {
  tab: TabId
  onTab: (tab: TabId) => void
  onTelly: () => void
  onTool: (tool: Tool) => void
  onClose: () => void
}

type Mood = keyof typeof MUSIC_MOODS

const LAYER = { background: 'rgba(18, 10, 14, 0.55)', display: 'block', padding: 0, zIndex: 200 }

const STORY: [Tool, string, string][] = [
  ['handouts', 'Documentos e pistas', 'pergaminho'],
  ['quests', 'Quadro de missões', 'alvo'],
  ['scenes', 'Cenas ilustradas', 'imagem'],
  ['speech', 'Fala de NPC', 'conversa'],
  ['journal', 'Diário de campanha', 'campanha'],
  ['recap', 'Resumo da sessão', 'metricas'],
]
const TACTICS: [Tool, string, string][] = [
  ['auras', 'Auras', 'magia'],
  ['movement', 'Movimento do grupo', 'passos'],
  ['conditions', 'Condições e efeitos', 'ficha'],
  ['npc', 'Gerar NPC', 'bestiario'],
]

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'erro desconhecido')

function Item({ label, icon, onClick }: { label: string, icon: string, onClick: () => void }) {
  return <button type="button" className="drawer-item" onClick={onClick}><Glyph name={icon} size={20} />{label}</button>
}

export default function Menu({ tab, onTab, onTelly, onTool, onClose }: Props) {
  const { isOnline, broadcast } = useServer()
  const fileInput = useRef<HTMLInputElement>(null)
  const [isMuted, setIsMuted] = useState(() => sfx.isMuted())
  const [mood, setMood] = useState(() => dynamicMusic.getMood() as Mood)

  const then = (run: () => void) => () => { run(); onClose() }
  const openTools = (tools: [Tool, string, string][]) => tools.map(([id, label, icon]) => <Item key={id} label={label} icon={icon} onClick={then(() => onTool(id))} />)

  const changeMood = (next: Mood) => {
    setMood(next)
    dynamicMusic.setMood(next)
    if (isOnline) broadcast('ambient_music_change', { mood: next })
  }

  const exportCampaign = async () => {
    try {
      await exportCampaignFile(db)
      playSound('turn_alert')
    } catch (error) {
      window.alert(`Não foi possível exportar: ${messageOf(error)}`)
    }
  }

  const importCampaign = async (file: File | undefined) => {
    if (!file) return
    try {
      await restoreCampaignFile(db, file)
      onClose()
    } catch (error) {
      window.alert(`Não foi possível restaurar: ${messageOf(error)}`)
    }
  }

  return (
    <DialogLayer label="Menu" onClose={onClose} closeOnBackdrop style={LAYER}>
      <nav className="drawer" aria-label="Menu principal">
        <div className="drawer-head">
          <h2>Coalizão</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar menu"><Glyph name="fechar" size={20} /></button>
        </div>
        <div className="drawer-pages">
          {TABS.map(({ id, label, icon }) => (
            <button key={id} type="button" className={`drawer-tile ${tab === id ? 'active' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={then(() => onTab(id))}>
              <Glyph name={icon} size={22} />
              {label}
            </button>
          ))}
        </div>
        <details>
          <summary>Narrativa<Glyph name="abaixo" size={16} /></summary>
          {openTools(STORY)}
        </details>
        <details>
          <summary>Tática<Glyph name="abaixo" size={16} /></summary>
          {openTools(TACTICS)}
        </details>
        <details>
          <summary>Som<Glyph name="abaixo" size={16} /></summary>
          <Item label={ambientSynth.getTheme() === 'none' ? 'Ambiência' : 'Ambiência (tocando)'} icon="sinal" onClick={then(() => onTool('ambience'))} />
          <Item label={isMuted ? 'Ligar efeitos sonoros' : 'Silenciar efeitos sonoros'} icon={isMuted ? 'mudo' : 'som'} onClick={() => setIsMuted(sfx.toggleMute())} />
          <label className="drawer-field">
            <span className="input-label">Clima da música</span>
            <select className="input select" value={mood} onChange={event => changeMood(event.target.value as Mood)}>
              {Object.values(MUSIC_MOODS).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </details>
        <details>
          <summary>Sessão<Glyph name="abaixo" size={16} /></summary>
          <Item label="Modo telão" icon="telao" onClick={then(onTelly)} />
          <Item label="Importar campanha" icon="subir" onClick={() => fileInput.current?.click()} />
          <Item label="Exportar campanha" icon="baixar" onClick={then(() => { void exportCampaign() })} />
          <Item label="Configurações" icon="ajustes" onClick={then(() => onTool('settings'))} />
        </details>
        <input
          ref={fileInput}
          type="file"
          hidden
          accept=".coalizao,.json"
          onChange={event => {
            void importCampaign(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </nav>
    </DialogLayer>
  )
}
