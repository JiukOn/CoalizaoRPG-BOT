import type { PlayerMessage } from '../protocol/messages.ts'
import { askBot } from './botCommands.ts'
import { relayChat } from './chat.ts'
import { answerAtDoor } from './doorMessages.ts'
import { applyEntityChanges, filterMovement, findEntityKey, ownsEntity, tableIdOf, type TableEntity } from './gameState.ts'
import { describeCritical } from './highlights.ts'
import { describeError, log } from './log.ts'
import { runPlayerAction } from './playerActions.ts'
import { applyPlayerDamage, resolvePlayerAttack } from './playerCombat.ts'
import { answerRollRequest } from './rollRequests.ts'
import type { Client, Room } from './room.ts'

type DataOf<Type extends PlayerMessage['type']> = Extract<PlayerMessage, { type: Type, data: unknown }>['data']

const signatureOf = ({ playerName, playerId }: Client) => ({ from: playerName, playerId })

function tellMasterOfChange(room: Room, client: Client, entity: TableEntity, changes: Partial<TableEntity>) {
  room.toHost({ type: 'token_move', data: { id: tableIdOf(entity), changes }, ...signatureOf(client) })
}

function moveToken(room: Room, client: Client, { id, changes }: DataOf<'token_move'>) {
  const key = findEntityKey(room.gameState, id)
  const entity = key === null ? undefined : room.gameState?.entityMap[key]
  if (!ownsEntity(client.characterId, entity)) {
    room.send(client, { type: 'error', code: 'not_owner', message: 'Você só pode alterar o seu personagem.' })
    return
  }
  const movement = filterMovement(changes, entity)
  if (Object.keys(movement).length === 0) return
  const updated = applyEntityChanges(room.gameState, key, movement)!
  tellMasterOfChange(room, client, updated.entity, movement)
  room.sync.sendEntityChanges(updated, movement, client)
}

function attack(room: Room, client: Client, request: DataOf<'attack_request'>) {
  const data = resolvePlayerAttack({ ...client, gameState: room.gameState }, request)
  if (!data) {
    room.send(client, { type: 'error', code: 'invalid_attack', message: 'Ataque inválido: confira o alvo e se o seu personagem está consciente.' })
    return
  }
  const event = { type: 'combat_event', data, ...signatureOf(client) }
  room.toHost(event)
  room.toPlayers(event, client)
  room.tellRoll(client.playerName, data.summary)
  if (data.attackRoll === 20) room.tellHighlight(describeCritical(client.playerName))
  room.send(client, { type: 'attack_result', data })
}

function applyDamage(room: Room, client: Client, request: DataOf<'apply_damage'>) {
  const result = applyPlayerDamage({ ...client, gameState: room.gameState }, request)
  if (!result) return
  tellMasterOfChange(room, client, result.entity, result.changes)
  room.sync.sendEntityChanges(result, result.changes)
  relayChat(room, client, client.playerName, { text: result.text })
}

function saveNotes(room: Room, { playerName }: Client, notes: string) {
  try {
    room.notes.save(playerName, notes)
  } catch (error) {
    log('error', `Não consegui guardar as anotações de ${playerName}: ${describeError(error)}`)
  }
}

export function answerPlayer(room: Room, client: Client, message: PlayerMessage) {
  switch (message.type) {
    case 'ping':
    case 'get_characters':
    case 'join':
      answerAtDoor(room, client, message)
      break
    case 'player_action':
      runPlayerAction(room, client, message.data)
      break
    case 'token_move':
      moveToken(room, client, message.data)
      break
    case 'attack_request':
      attack(room, client, message.data)
      break
    case 'apply_damage':
      applyDamage(room, client, message.data)
      break
    case 'map_ping': {
      const ping = { type: 'map_ping', data: { ...message.data, author: client.playerName } }
      room.toHost(ping)
      room.toPlayers(ping, client)
      break
    }
    case 'roll_request_answer':
      answerRollRequest(room, client, message.id, message.tendency)
      break
    case 'bot_perguntar':
      askBot(room, client, message)
      break
    case 'notes_save':
      saveNotes(room, client, message.notes)
      break
    case 'chat_message':
      relayChat(room, client, client.playerName, message)
  }
}
