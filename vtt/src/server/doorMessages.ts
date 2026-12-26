import { randomUUID } from 'node:crypto'
import type { DoorMessage } from '../protocol/messages.ts'
import { answerBotAtDoor } from './botMessages.ts'
import { checkHeroPassword, findHero, listHeroes } from './heroes.ts'
import { listLocalAddresses } from './localAccess.ts'
import { log } from './log.ts'
import type { Client, Room } from './room.ts'
import { showRollRequests, tellRollRequests } from './rollRequests.ts'
import { getI18nText } from '../rules/text.ts'

type MessageOf<Type extends DoorMessage['type']> = Extract<DoorMessage, { type: Type }>

const MAX_PLAYERS = 8
const USED_LINK = 'Este link já foi usado ou venceu. Peça outro com /mesa entrar, no Discord.'
const TOO_MANY = 'Muitas tentativas. Espere um minuto e tente de novo.'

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

function welcomePlayer(room: Room, client: Client, message: MessageOf<'join'>) {
  const { characterPassword, resumeToken, ticket, pass } = message
  const refuse = (code: string, text: string) => room.send(client, { type: 'error', code, message: text })

  const previous = resumeToken ? room.players().find(player => player.resumeToken === resumeToken) : undefined
  const others = room.players().filter(player => player !== previous && player !== client)
  if (others.length >= MAX_PLAYERS) return refuse('room_full', `Sala cheia (máximo ${MAX_PLAYERS} jogadores).`)
  if (room.hosts().length === 0 && room.roster.length === 0) {
    return refuse('host_offline', 'O Mestre ainda não está conectado. Tente novamente em alguns segundos.')
  }

  const isFromDiscord = Boolean(ticket || pass)
  const invitation = (ticket && room.tickets.readTicket(ticket)) || (pass && room.tickets.readPass(pass)) || null
  const invitedId = invitation?.heroId ?? null
  if (isFromDiscord && !invitedId) return refuse('invalid_ticket', USED_LINK)

  const hero = findHero(room.roster, room.gameState, { characterId: invitedId ?? message.characterId, playerName: message.playerName })
  if (invitedId && !hero) return refuse('hero_missing', 'Seu herói não está mais nesta mesa. Fale com o Mestre.')
  const playerName = invitedId && hero ? getI18nText(hero.name) : message.playerName
  if (hero && !invitedId) {
    const verdict = room.access.tryHeroPassword(client.origin, String(hero.id), checkHeroPassword(hero, characterPassword))
    if (verdict === 'blocked') return refuse('too_many_attempts', TOO_MANY)
    if (verdict === 'wrong') {
      log('warn', `Senha errada para ${playerName}.`)
      return refuse('wrong_password', 'Senha incorreta para este personagem.')
    }
  }

  const heroId = hero?.id ?? null
  const isTaken = others.some(player => player.playerName.toLowerCase() === playerName.toLowerCase()
    || (heroId !== null && String(player.characterId) === String(heroId)))
  if (isTaken) return refuse('already_online', 'Este personagem já está conectado na sessão.')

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
    account: invitation?.account ?? previous?.account,
  } satisfies Partial<Client>)
  if (ticket) room.tickets.spend(ticket)
  log('info', `${playerName} entrou na mesa${isFromDiscord ? ' pelo Discord' : ''}.`)

  room.send(client, {
    type: 'welcome',
    playerId: client.playerId,
    playerName,
    characterId: heroId,
    resumeToken: client.resumeToken,
    ...(invitation && { pass: room.tickets.createPass(invitation) }),
    ...room.sync.snapshot(client),
    quests: room.quests,
    notes: room.notes.load(playerName),
  })
  room.showCatalog(client)
  tellRollRequests(room, client)
  room.toHost({ type: 'player_joined', playerName, playerId: client.playerId })
  room.tellBots()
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
    case 'get_characters':
    case 'join': {
      const verdict = room.access.tryCode(client.origin, message.campaignCode === room.code)
      if (verdict === 'blocked') {
        room.send(client, { type: 'error', code: 'too_many_attempts', message: TOO_MANY })
      } else if (verdict === 'wrong') {
        room.send(client, { type: 'error', code: 'invalid_code', message: 'Código de campanha inválido.' })
      } else if (message.type === 'join') {
        welcomePlayer(room, client, message)
      } else {
        room.send(client, { type: 'character_list', characters: listHeroes(room.roster, room.gameState).map(room.pictures.linkEntity) })
      }
    }
  }
}
