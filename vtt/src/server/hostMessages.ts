import type { HostMessage } from '../protocol/messages.ts'
import { applyMapPatch } from '../rules/mapPatch.ts'
import { askBot } from './botCommands.ts'
import { relayChat } from './chat.ts'
import { answerAtDoor } from './doorMessages.ts'
import { applyEntityChanges } from './gameState.ts'
import { awardXp } from './playerActions.ts'
import { cancelRollRequest, requestRoll } from './rollRequests.ts'
import { tellQuests, tellReveal } from './highlights.ts'
import type { Client, Room } from './room.ts'

export function answerHost(room: Room, client: Client, message: HostMessage) {
  switch (message.type) {
    case 'ping':
    case 'host_hello':
      answerAtDoor(room, client, message)
      break
    case 'new_code_request':
      room.renewCode()
      break
    case 'internet_open':
      if (client.isLocal) void room.internet.open()
      break
    case 'internet_close':
      room.internet.close()
      break
    case 'discord_pair':
      if (!room.discord.pair(message.code)) break
      room.logins.clear()
      for (const bot of room.bots()) bot.ws.close()
      if (client.isLocal) void room.internet.open()
      break
    case 'discord_unpair':
      room.discord.unpair()
      room.logins.clear()
      for (const bot of room.bots()) bot.ws.close()
      break
    case 'discord_opens_internet':
      if (client.isLocal) room.discord.setOpensInternet(message.isOn)
      break
    case 'roll_request':
      requestRoll(room, message.data)
      break
    case 'roll_request_cancel':
      cancelRollRequest(room, message.data.id)
      break
    case 'bot_perguntar':
      askBot(room, client, message)
      break
    case 'bot_combate_feito':
    case 'bot_ficha_atual':
      if (client !== room.hosts()[0]) break
      for (const bot of room.bots()) room.send(bot, message)
      break
    case 'bot_resumo':
    case 'bot_ficha_ligar':
    case 'bot_ficha_desligar':
    case 'bot_ficha_decidir':
      for (const bot of room.bots()) room.send(bot, message)
      break
    case 'game_state_update':
      room.gameState = message.data
      room.sync.sendState()
      break
    case 'map_update':
      room.mapState = message.data
      room.sync.sendMap()
      break
    case 'map_patch':
      if (!room.mapState) break
      room.mapState = applyMapPatch(room.mapState, message.data)
      room.sync.sendMapPatch(message.data)
      break
    case 'entity_update': {
      const { id, changes } = message.data
      const updated = applyEntityChanges(room.gameState, id, changes)
      if (updated) room.sync.sendEntityChanges(updated, changes)
      break
    }
    case 'turn_change': {
      const { order, round, currentIndex, isFighting } = message.data
      if (room.gameState) {
        room.gameState = {
          ...room.gameState,
          ...(order && { order }),
          ...(round !== undefined && { round }),
          ...(currentIndex !== undefined && { currentIndex }),
          ...(isFighting !== undefined && { isFighting }),
        }
      }
      room.sync.sendTurnChange(message.data)
      break
    }
    case 'roster_update':
      room.roster = message.characters
      break
    case 'award_xp':
      awardXp(room, room.players(), message.data.amount)
      room.toPlayers(message)
      break
    case 'quest_update':
      if (!message.data.isSync) tellQuests(room, message.data.quests)
      room.quests = message.data.quests
      room.toPlayers({ type: 'quest_update', quests: room.quests })
      break
    case 'chat_message':
      relayChat(room, client, message.data.sender, message.data)
      break
    case 'map_ping':
    case 'ambient_change':
    case 'ambient_music_change':
    case 'npc_dialogue':
      room.toPlayers(message)
      break
    case 'handout_reveal':
    case 'scene_reveal':
      room.toPlayers(message)
      tellReveal(room, message)
  }
}
