import { randomUUID } from 'node:crypto'
import { podeSerPublico, type ComandoDoBot, type NomeDeComando } from '@coalizao/compartilhado/comandos.ts'
import type { MensagemDaMesa, RespostaDoBot } from '@coalizao/compartilhado/mensagens.ts'
import type { BotAnswer } from '../protocol/discord.ts'
import type { Client, Room } from './room.ts'

const ANSWER_MS = 4 * 60_000
const MAX_WAITING = 3
const MASTER = 'Mestre'
const PROBLEM = '⚠️ Não deu certo'

type Answer = Pick<BotAnswer, 'comando' | 'titulo' | 'texto' | 'rodape'>

interface Question {
  author: Client
  comando: NomeDeComando
  isForAll: boolean
  timer: NodeJS.Timeout
}

export type Questions = Map<string, Question>

const nameOf = ({ role, playerName }: Client) => role === 'host' ? MASTER : playerName

function findAuthor(room: Room, author: Client): Client | undefined {
  if (room.clients.has(author)) return author
  if (author.role === 'host') return room.hosts()[0]
  return room.players().find(({ playerId }) => playerId === author.playerId)
}

function tellAuthor(room: Room, author: Client, answer: Answer) {
  const reader = findAuthor(room, author)
  if (reader) room.send(reader, { type: 'bot_resposta', ...answer, quem: nameOf(author), todos: false } satisfies BotAnswer)
}

const refuse = (room: Room, author: Client, comando: NomeDeComando, texto: string) => tellAuthor(room, author, { comando, titulo: PROBLEM, texto })

export function askBot(room: Room, author: Client, { comando, texto, todos }: ComandoDoBot) {
  const [bot] = room.bots()
  if (!bot) return refuse(room, author, comando, 'O bot do Discord não está na mesa agora. O Mestre pode ver a ligação na aba Servidor.')
  if ([...room.questions.values()].filter(question => question.author === author).length >= MAX_WAITING) {
    return refuse(room, author, comando, 'Espere as respostas que você já pediu.')
  }
  const pedido = randomUUID()
  const timer = setTimeout(() => {
    room.questions.delete(pedido)
    refuse(room, author, comando, 'O bot demorou demais para responder. Tente de novo.')
  }, ANSWER_MS)
  timer.unref()
  room.questions.set(pedido, { author, comando, isForAll: todos && podeSerPublico({ comando, texto }), timer })
  room.send(bot, {
    type: 'bot_comando',
    pedido,
    quem: nameOf(author),
    mestre: author.role === 'host',
    ...(author.role === 'player' && author.account && { conta: author.account }),
    comando,
    texto,
    todos,
  } satisfies MensagemDaMesa)
}

export function deliverAnswer(room: Room, { pedido, titulo, texto, rodape, falhou }: RespostaDoBot) {
  const question = room.questions.get(pedido)
  if (!question) return
  clearTimeout(question.timer)
  room.questions.delete(pedido)
  const answer = { comando: question.comando, titulo, texto, ...(rodape && { rodape }) }
  if (!question.isForAll || falhou) return tellAuthor(room, question.author, answer)
  const message = { type: 'bot_resposta', ...answer, quem: nameOf(question.author), todos: true } satisfies BotAnswer
  room.toHost(message)
  room.toPlayers(message)
}

export function dropQuestions(room: Room) {
  for (const { author, comando, timer } of room.questions.values()) {
    clearTimeout(timer)
    refuse(room, author, comando, 'O bot saiu da mesa antes de responder. Tente de novo quando ele voltar.')
  }
  room.questions.clear()
}
