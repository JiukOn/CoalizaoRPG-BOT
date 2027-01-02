import { provar } from '@coalizao/compartilhado/ligacao.ts'
import { expect } from '@playwright/test'
import WebSocket from 'ws'
import { DISCORD_LINK } from './discordLink.ts'

type Message = { type: string } & Record<string, string>

export async function joinAsBot() {
  const ws = new WebSocket('ws://localhost:3001')
  const inbox: Message[] = []
  ws.on('message', data => inbox.push(JSON.parse(String(data))))
  await new Promise(resolve => ws.once('open', resolve))
  const send = (message: object) => ws.send(JSON.stringify(message))
  const next = async (type: string) => {
    await expect.poll(() => inbox.some(message => message.type === type)).toBe(true)
    return inbox.splice(inbox.findIndex(message => message.type === type), 1)[0]!
  }
  send({ type: 'bot_ola', mesa: DISCORD_LINK.mesa, desafio: 'nosso' })
  const { desafio } = await next('bot_desafio')
  send({ type: 'bot_prova', prova: provar(DISCORD_LINK.chave, 'bot', desafio!, 'nosso') })
  return { ws, send, next, seen: () => inbox.filter(({ type }) => type === 'bot_rolagem').map(({ texto }) => texto).join('\n') }
}
