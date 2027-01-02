import type { Bilhete, MensagemDaMesa, MensagemDoBot, MudancaDoBot, FichasDoBot, RespostaDoBot, CatalogoDoBot, PedidoDeCombate } from '@coalizao/compartilhado/mensagens.ts'
import { novoDesafio, provaConfere, provar } from '@coalizao/compartilhado/ligacao.ts'
import { deliverAnswer } from './botCommands.ts'
import { findHeroOfPlayer } from './heroes.ts'
import { log } from './log.ts'
import { orderBattle } from './publicBattle.ts'
import type { Client, Room } from './room.ts'

type MessageOf<Type extends MensagemDoBot['type']> = Extract<MensagemDoBot, { type: Type }>

const challenges = new WeakMap<Client, { ours: string, theirs: string }>()

function refuse(room: Room, client: Client) {
  log('warn', 'Um bot tentou entrar na mesa sem a chave certa.')
  room.send(client, { type: 'error', code: 'bot_refused', message: 'Esta mesa não reconhece o bot. Use /mesa conectar de novo.' })
  client.ws.close()
}

export function answerBotAtDoor(room: Room, client: Client, message: MessageOf<'bot_ola' | 'bot_prova'>) {
  const link = room.discord.link()
  if (!link) return refuse(room, client)

  if (message.type === 'bot_ola') {
    if (message.mesa !== link.mesa) return refuse(room, client)
    const ours = novoDesafio()
    challenges.set(client, { ours, theirs: message.desafio })
    room.send(client, { type: 'bot_desafio', desafio: ours, prova: provar(link.chave, 'vtt', message.desafio, ours) } satisfies MensagemDaMesa)
    return
  }

  const challenge = challenges.get(client)
  challenges.delete(client)
  if (!challenge || !provaConfere(provar(link.chave, 'bot', challenge.ours, challenge.theirs), message.prova)) return refuse(room, client)
  for (const other of room.bots()) {
    room.clients.delete(other)
    other.ws.close()
  }
  client.role = 'bot'
  log('info', 'O bot do Discord entrou na mesa.')
  room.tellBots()
  room.tellBattle(true)
  room.tellDiscord()
}

export function answerBot(room: Room, client: Client, message: MessageOf<'bot_entrada' | 'bot_login_feito' | 'bot_rolou' | 'bot_recompensa' | 'bot_copia_pedir' | 'bot_copia_guardada'> | FichasDoBot | MudancaDoBot | RespostaDoBot | CatalogoDoBot | PedidoDeCombate) {
  if (message.type === 'bot_combate_pedir') return orderBattle(room, client, message)
  if (message.type === 'bot_catalogo') {
    room.catalogNames = message
    return room.showCatalog()
  }
  if (message.type === 'bot_login_feito') return room.logins.answer(message)
  if (message.type === 'bot_resposta') return deliverAnswer(room, message)
  if (message.type === 'bot_fichas') {
    room.sheets = message
    return room.toHost(message)
  }
  if (message.type === 'bot_ficha_mudar') {
    const [host] = room.hosts()
    if (host) room.send(host, message)
    return
  }
  if (message.type === 'bot_copia_pedir') {
    return room.send(client, { type: 'bot_copia_senha', pedido: message.pedido, senha: room.copies.issuePass(), versao: room.copies.version() } satisfies MensagemDaMesa)
  }
  if (message.type === 'bot_copia_guardada') {
    room.copiedAt = message.em
    return room.tellDiscord()
  }
  if (message.type === 'bot_rolou') {
    const roll = { type: 'chat_message', sender: `${message.quem} (Discord)`, text: message.texto, isWhisper: false, timestamp: new Date().toISOString() }
    room.toHost(roll)
    return room.toPlayers(roll)
  }
  if (message.type === 'bot_recompensa') {
    const hero = findHeroOfPlayer(room, message.personagem)
    for (const player of room.players()) {
      if (hero?.id != null && String(player.characterId) === String(hero.id)) room.send(player, { type: 'sheet_reward', data: { xp: message.xp, money: message.dinheiro } })
    }
    return
  }
  const { pedido, personagem, conta } = message
  const answer = (result: Omit<Bilhete, 'type' | 'pedido'>) => room.send(client, { type: 'bot_bilhete', pedido, ...result } satisfies Bilhete)
  if (room.hosts().length === 0 && room.roster.length === 0) return answer({ situacao: 'sem_mestre' })
  const hero = findHeroOfPlayer(room, personagem)
  if (hero?.id == null) return answer({ situacao: 'sem_heroi' })
  return answer({ situacao: 'pronto', heroi: hero.name.slice(0, 200), bilhete: room.tickets.issue(hero.id, conta) })
}
