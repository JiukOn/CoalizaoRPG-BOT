import Modal from '../ui/Modal.tsx'
import type { Dialogue } from '../dialogue.ts'
import Settings from '../Settings.tsx'
import AuraActivation from './AuraActivation.tsx'
import Invitation from './connection/Invitation.tsx'
import { PasswordForm } from './connection/ServerPage.tsx'
import { useServer } from './connection/useServer.ts'
import GroupMovement from './GroupMovement.tsx'
import type { MapBeing } from './map/useMapTools.ts'
import SessionRecap from './metrics/SessionRecap.tsx'
import NpcGenerator from './NpcGenerator.tsx'
import Ambience from './story/Ambience.tsx'
import Handouts from './story/Handouts.tsx'
import Journal from './story/Journal.tsx'
import Quests from './story/Quests.tsx'
import Scenes from './story/Scenes.tsx'
import Speech from './story/Speech.tsx'
import type { UpdateBeing } from './table/being.ts'
import Conditions from './table/Conditions.tsx'
import { MASTER } from './table/messages.ts'

export type Tool =
  | 'invitation' | 'settings' | 'ambience' | 'npc'
  | 'handouts' | 'quests' | 'scenes' | 'speech' | 'journal' | 'recap'
  | 'auras' | 'movement' | 'conditions'

interface Props {
  tool: Tool
  beings: MapBeing[]
  onUpdate: UpdateBeing
  onAdd: (record: object) => void
  onSpeak: (dialogue: Dialogue) => void
  onClose: () => void
}

function InvitationWindow({ onClose }: { onClose: () => void }) {
  const { status, isOnline } = useServer()
  return (
    <Modal isOpen onClose={onClose} title="Convidar jogadores">
      {isOnline && <Invitation />}
      {status === 'refused' && <PasswordForm />}
      {!isOnline && status !== 'refused' && <p>A mesa está fechada. Rode npm start na pasta do projeto ou abra a mesa em Servidor, no menu.</p>}
    </Modal>
  )
}

export default function ToolWindow({ tool, beings, onUpdate, onAdd, onSpeak, onClose }: Props) {
  const { isOnline, broadcast, discord, publishStory } = useServer()
  const send = (type: string) => (content: object) => { if (isOnline) broadcast(type, content) }
  const announce = (text: string) => send('chat_message')({ text, sender: MASTER })

  switch (tool) {
    case 'invitation': return <InvitationWindow onClose={onClose} />
    case 'settings': return <Settings onClose={onClose} />
    case 'ambience': return <Ambience onClose={onClose} onChange={(theme, volume) => send('ambient_change')({ theme, volume })} />
    case 'npc': return <NpcGenerator onClose={onClose} onAddEntity={onAdd} />
    case 'handouts': return <Handouts isOnline={isOnline} onReveal={send('handout_reveal')} onClose={onClose} />
    case 'quests': return <Quests onShare={quests => send('quest_update')({ quests })} onClose={onClose} />
    case 'scenes': return <Scenes isOnline={isOnline} onReveal={send('scene_reveal')} onClose={onClose} />
    case 'journal': return <Journal onClose={onClose} />
    case 'recap': return <SessionRecap online={isOnline} onClose={onClose} onSend={announce} isBotHere={discord.isBotHere} onPublish={publishStory} />
    case 'auras': return <AuraActivation entities={beings} onClose={onClose} onUpdateEntity={onUpdate} onAnnounce={announce} />
    case 'movement': return <GroupMovement entities={beings} onClose={onClose} onAnnounce={announce} />
    case 'conditions': return <Conditions beings={beings} onUpdate={onUpdate} onAnnounce={announce} onClose={onClose} />
    case 'speech': return (
      <Speech
        isOnline={isOnline}
        onClose={onClose}
        onSpeak={dialogue => {
          send('npc_dialogue')(dialogue)
          onSpeak(dialogue)
        }}
      />
    )
  }
}
