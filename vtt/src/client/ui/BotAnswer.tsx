import type { BotAnswer as Answer } from '../../protocol/discord.ts'
import RichText from './RichText.tsx'

export default function BotAnswer({ answer: { titulo, texto, rodape, quem, todos } }: { answer: Answer }) {
  return (
    <>
      <strong>{titulo}</strong>
      <small className="text-muted"> {todos ? `para a mesa, a pedido de ${quem}` : 'só você vê'}</small>
      {'\n'}
      <RichText text={texto} />
      {rodape && <small className="text-muted">{'\n'}{rodape}</small>}
    </>
  )
}
