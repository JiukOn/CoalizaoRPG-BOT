import { combateFeitoSchema, fichaDaMesaSchema, olaDoBotSchema, pedidoAoBotSchema, provaDoBotSchema, resumoDaSessaoSchema } from '@coalizao/compartilhado/mensagens.ts'
import { z } from 'zod'
import type { Entity } from '../rules/entity.ts'
import { rollRequestAnswerSchema, rollRequestCancelSchema, rollRequestSchema } from './rollRequests.ts'
import { playerActionMessageSchema } from './playerActions.ts'

export interface TableEntity extends Entity {
  name?: unknown
  surname?: unknown
  password?: unknown
  avatar?: string
  mapX?: number
  mapY?: number
  [key: string]: unknown
}

const id = z.union([z.string(), z.number()])
const content = z.record(z.string(), z.unknown())
const entity = z.custom<TableEntity>(value => typeof value === 'object' && value !== null && !Array.isArray(value))
const place = { x: z.number(), y: z.number(), color: z.string().optional(), author: z.string().optional() }

const chat = {
  text: z.string().trim().min(1),
  target: z.string().nullish(),
  isWhisper: z.boolean().optional(),
  timestamp: z.string().optional(),
}

const turn = {
  order: z.array(entity).optional(),
  round: z.number().nonnegative().optional(),
  currentIndex: z.number().optional(),
  isFighting: z.boolean().optional(),
}

const relayed = <Type extends string>(type: Type) => z.object({ type: z.literal(type), data: content })

const ping = z.object({ type: z.literal('ping') })

const hostHello = z.object({
  type: z.literal('host_hello'),
  sessionCode: z.string().optional(),
  masterPassword: z.string().optional(),
})

const getCharacters = z.object({ type: z.literal('get_characters'), campaignCode: z.string() })

const join = z.object({
  type: z.literal('join'),
  campaignCode: z.string(),
  playerName: z.string().trim().min(1).max(50),
  characterId: id.optional(),
  characterPassword: z.string().optional(),
  resumeToken: z.string().optional(),
  ticket: z.string().max(100).optional(),
  pass: z.string().max(500).optional(),
})

export const doorMessageSchema = z.discriminatedUnion('type', [ping, hostHello, getCharacters, join, olaDoBotSchema, provaDoBotSchema])

export const hostMessageSchema = z.discriminatedUnion('type', [
  ping,
  hostHello,
  z.object({ type: z.literal('new_code_request') }),
  z.object({ type: z.literal('internet_open') }),
  z.object({ type: z.literal('internet_close') }),
  z.object({ type: z.literal('discord_pair'), code: z.string().max(2000) }),
  z.object({ type: z.literal('discord_unpair') }),
  z.object({ type: z.literal('discord_opens_internet'), isOn: z.boolean() }),
  ...fichaDaMesaSchema.options,
  rollRequestSchema,
  rollRequestCancelSchema,
  pedidoAoBotSchema,
  combateFeitoSchema,
  resumoDaSessaoSchema,
  z.object({ type: z.literal('game_state_update'), data: z.object({ ...turn, entityMap: z.record(z.string(), entity) }) }),
  z.object({ type: z.literal('map_update'), data: content }),
  z.object({ type: z.literal('map_patch'), data: z.object({ fields: content, revealed: z.array(z.string()), hidden: z.array(z.string()) }) }),
  z.object({ type: z.literal('entity_update'), data: z.object({ id, changes: content }) }),
  z.object({ type: z.literal('turn_change'), data: z.object({ ...turn, currentEntityName: z.unknown() }) }),
  z.object({ type: z.literal('roster_update'), characters: z.array(entity) }),
  z.object({ type: z.literal('award_xp'), data: z.object({ amount: z.number().nonnegative(), reason: z.string().optional() }) }),
  z.object({ type: z.literal('quest_update'), data: z.object({ quests: z.array(content), isSync: z.boolean().optional() }) }),
  z.object({ type: z.literal('chat_message'), data: z.object({ ...chat, sender: z.string().default('Mestre') }) }),
  z.object({ type: z.literal('map_ping'), data: z.object(place) }),
  relayed('ambient_change'),
  relayed('ambient_music_change'),
  relayed('handout_reveal'),
  relayed('scene_reveal'),
  relayed('npc_dialogue'),
])

export const playerMessageSchema = z.discriminatedUnion('type', [
  ping,
  getCharacters,
  join,
  playerActionMessageSchema,
  rollRequestAnswerSchema,
  z.object({ type: z.literal('token_move'), data: z.object({ id, changes: content }) }),
  z.object({ type: z.literal('attack_request'), data: z.object({ targetId: id, attackType: z.enum(['melee', 'ranged', 'magic']) }) }),
  z.object({ type: z.literal('apply_damage'), data: z.object({ targetId: id, amount: z.number().int().min(1).max(100) }) }),
  z.object({ type: z.literal('map_ping'), data: z.object(place) }),
  pedidoAoBotSchema,
  z.object({ type: z.literal('notes_save'), notes: z.string() }),
  z.object({ type: z.literal('chat_message'), ...chat, text: chat.text.max(1000) }),
])

export type DoorMessage = z.infer<typeof doorMessageSchema>
export type HostMessage = z.infer<typeof hostMessageSchema>
export type PlayerMessage = z.infer<typeof playerMessageSchema>
