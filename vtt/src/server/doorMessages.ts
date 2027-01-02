import { createHmac, randomUUID } from 'node:crypto'
import type { MensagemDaMesa } from '@coalizao/compartilhado/mensagens.ts'
import type { DoorMessage } from '../protocol/messages.ts'
import { answerBotAtDoor } from './botMessages.ts'
import { findHero, findHeroOfPlayer } from './heroes.ts'
import { listLocalAddresses } from './localAccess.ts'
import { describeError, log } from './log.ts'
import { keyOf, type Login } from './logins.ts'
import type { Client, Room } from './room.ts'
import { showRollRequests, tellRollRequests } from './rollRequests.ts'
import type { Invitation } from './tickets.ts'
import { getI18nText } from '../rules/text.ts'

type MessageOf<Type extends DoorMessage['type']> = Extract<DoorMessage, { type: Type }>

const MAX_PLAYERS = 8
const USED_LINK = 'Este link já foi usado ou venceu. Peça outro com /mesa entrar, no Discord.'
const OLD_PASS = 'Sua entrada venceu. Entre de novo com usuário e senha.'
const WRONG_LOGIN = 'Usuário ou senha incorretos. São os mesmos de /personagem entrar, no Discord.'
const LOCKED = 'Este login foi travado por muitas tentativas erradas. Espere um pouco ou fale com o Mestre.'
const NO_DISCORD = 'Esta mesa ainda não está ligada ao Discord, e é de lá que vêm o usuário e a senha. Peça ao Mestre para ligar em Servidor.'
const BOT_OFFLINE = 'O bot do Discord não está na mesa agora, e sem ele só entra quem já entrou antes com esta mesma senha.'
const HOST_OFFLINE = 'O Mestre ainda não está conectado. Tente novamente em alguns segundos.'
const TOO_MANY = 'Muitas tentativas. Espere um minuto e tente de novo.'

const signingIn = new WeakSet<Client>()

function findHostRefusal({ access }: Room, { isLocal, origin }: Client, password: string | undefined): string {
  if (access.hasMasterPassword) {
    const verdict = access.tryMasterPassword(origin, password)
    if (verdict === 'blocked') return TOO_MANY
    return verdict === 'ok' ? '' : 'Senha do Mestre incorreta.'
  }
  return isLocal ? '' : 'Para conectar o Mestre por outra máquina, inicie o servidor com MASTER_PASSWORD.'
}

function welcomeHost(room: Room, client: Client, { sessionCode, masterPassword }: MessageOf<'host_hello'>) {
  const refusal = findHostRefusal(room, client, masterPassword)
  if (refusal) {
    log('warn', `Mestre recusado: ${refusal}`)
    room.send(client, { type: 'error', code: 'host_auth_failed', message: refusal })
    return
  }
  client.role = 'host'
  room.restoreCode(sessionCode)
  log('info', 'O Mestre entrou na mesa.')
  room.send(client, {
    type: 'host_welcome',
    sessionCode: room.code,
    ips: listLocalAddresses(),
    internet: room.internet.status(),
    discord: room.discordStatus(),
    players: room.players().map(({ playerId, playerName }) => ({ id: playerId, name: playerName })),
  })
  room.tellMissed(client)
  room.tellBots()
  room.showSheets(client)
  room.showCatalog(client)
  showRollRequests(room)
}

const refuse = (room: Room, client: Client, code: string, message: string) => room.send(client, { type: 'error', code, message })

async function checkLogin(room: Room, client: Client, user: string, password: string): Promise<Login | null> {
  const link = room.discord.link()
  const [bot] = room.bots()
  if (!link) {
    refuse(room, client, 'no_discord', NO_DISCORD)
    return null
  }
  if (room.access.isLoginBlocked(client.origin, keyOf(user))) {
    refuse(room, client, 'too_many_attempts', TOO_MANY)
    return null
  }
  const fail = () => {
    room.access.failLogin(client.origin, keyOf(user))
    log('warn', `Login recusado para ${user}.`)
    refuse(room, client, 'wrong_password', WRONG_LOGIN)
    return null
  }

  const origem = createHmac('sha256', link.chave).update(`origem\n${client.origin}`).digest('base64url').slice(0, 22)
  const answer = bot ? await room.logins.ask(pedido => room.send(bot, { type: 'bot_login', pedido, usuario: user, senha: password, origem } satisfies MensagemDaMesa)) : null
  if (answer?.situacao === 'certo' && answer.personagem) {
    const login = { character: answer.personagem, account: answer.conta }
    room.logins.remember(user, password, login)
    return login
  }
  if (answer?.situacao === 'errado') {
    room.logins.forget(user, password)
    return fail()
  }
  if (answer?.situacao === 'travado') {
    refuse(room, client, 'too_many_attempts', LOCKED)
    return null
  }

  const known = room.logins.recall(user, password)
  if (known) return known
  room.access.failLogin(client.origin, keyOf(user))
  refuse(room, client, 'bot_offline', BOT_OFFLINE)
  return null
}

async function joinWithLogin(room: Room, client: Client, user: string, password: string) {
  if (signingIn.has(client)) return
  signingIn.add(client)
  try {
    const login = await checkLogin(room, client, user, password)
    if (!login || !room.clients.has(client)) return
    const hero = findHeroOfPlayer(room, login.character)
    if (hero) welcomePlayer(room, client, { heroId: String(hero.id), account: login.account })
    else if (room.hosts().length === 0 && room.roster.length === 0) refuse(room, client, 'host_offline', HOST_OFFLINE)
    else refuse(room, client, 'hero_missing', `Seu login está certo, mas ${login.character} ainda não está ligado a um herói desta mesa. Fale com o Mestre.`)
  } finally {
    signingIn.delete(client)
  }
}

function join(room: Room, client: Client, { username, password, resumeToken, ticket, pass }: MessageOf<'join'>) {
  if (ticket) {
    const invitation = room.tickets.readTicket(ticket)
    if (!invitation) return refuse(room, client, 'invalid_ticket', USED_LINK)
    if (welcomePlayer(room, client, invitation, resumeToken)) room.tickets.spend(ticket)
    return
  }
  if (pass) {
    const invitation = room.tickets.readPass(pass)
    if (!invitation) return refuse(room, client, 'invalid_ticket', OLD_PASS)
    welcomePlayer(room, client, invitation, resumeToken)
    return
  }
  if (!username || !password) return refuse(room, client, 'wrong_password', WRONG_LOGIN)
  joinWithLogin(room, client, username, password).catch(error => {
    log('error', `Não consegui conferir o login: ${describeError(error)}`)
    refuse(room, client, 'login_failed', BOT_OFFLINE)
  })
}

function welcomePlayer(room: Room, client: Client, invitation: Invitation, resumeToken?: string): boolean {
  const reject = (code: string, text: string) => {
    refuse(room, client, code, text)
    return false
  }

  const previous = resumeToken ? room.players().find(player => player.resumeToken === resumeToken) : undefined
  const others = room.players().filter(player => player !== previous && player !== client)
  if (others.length >= MAX_PLAYERS) return reject('room_full', `Sala cheia (máximo ${MAX_PLAYERS} jogadores).`)
  if (room.hosts().length === 0 && room.roster.length === 0) return reject('host_offline', HOST_OFFLINE)

  const hero = findHero(room.roster, room.gameState, invitation.heroId)
  if (hero?.id == null) return reject('hero_missing', 'Seu herói não está mais nesta mesa. Fale com o Mestre.')
  const heroId = hero.id
  const playerName = getI18nText(hero.name)

  const isTaken = others.some(player => player.playerName.toLowerCase() === playerName.toLowerCase()
    || String(player.characterId) === String(heroId))
  if (isTaken) return reject('already_online', 'Este personagem já está conectado na sessão.')

  if (previous && previous !== client) {
    room.clients.delete(previous)
    previous.ws.close()
  }
  Object.assign(client, {
    role: 'player',
    playerName,
    playerId: previous?.playerId || client.playerId || randomUUID(),
    characterId: heroId,
    resumeToken: previous?.resumeToken || randomUUID(),
    account: invitation.account ?? previous?.account,
  } satisfies Partial<Client>)
  log('info', `${playerName} entrou na mesa.`)

  room.send(client, {
    type: 'welcome',
    playerId: client.playerId,
    playerName,
    characterId: heroId,
    resumeToken: client.resumeToken,
    pass: room.tickets.createPass(invitation),
    ...room.sync.snapshot(client),
    quests: room.quests,
    notes: room.notes.load(playerName),
  })
  room.showCatalog(client)
  tellRollRequests(room, client)
  room.toHost({ type: 'player_joined', playerName, playerId: client.playerId })
  room.tellBots()
  return true
}

export function answerAtDoor(room: Room, client: Client, message: DoorMessage) {
  switch (message.type) {
    case 'ping':
      room.send(client, { type: 'pong' })
      return
    case 'host_hello':
      welcomeHost(room, client, message)
      return
    case 'bot_ola':
    case 'bot_prova':
      answerBotAtDoor(room, client, message)
      return
    case 'join': {
      const verdict = room.access.tryCode(client.origin, message.campaignCode === room.code)
      if (verdict === 'blocked') refuse(room, client, 'too_many_attempts', TOO_MANY)
      else if (verdict === 'wrong') refuse(room, client, 'invalid_code', 'Código de campanha inválido.')
      else join(room, client, message)
    }
  }
}
