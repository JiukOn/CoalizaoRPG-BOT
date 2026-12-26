import { z } from 'zod'
import { ATTRIBUTE_KEYS } from '../rules/attributes.ts'
import type { RollClass } from '../rules/dice.ts'
import { EQUIPMENT_SLOTS } from '../rules/equipment.ts'

const MAX_DICE = 10
const MAX_MODIFIER = 100

const id = z.string().max(80)
const name = z.string().trim().min(1).max(60)
const modifier = z.number().int().min(-MAX_MODIFIER).max(MAX_MODIFIER)
const targetId = z.union([z.string(), z.number()]).nullish()
const attribute = z.enum(ATTRIBUTE_KEYS)
const mode = z.enum(['normal', 'advantage', 'disadvantage']).default('normal')
const amount = z.number().int().min(1).max(999)
const bagEntry = { index: z.number().int().min(0).max(999), itemId: id }
const slot = z.enum(EQUIPMENT_SLOTS.map(({ key }) => key))
const test = { mode, tendency: id.nullish() }

export const playerActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('roll'),
    count: z.number().int().min(1).max(MAX_DICE).default(1),
    sides: z.union([z.literal(4), z.literal(20)]),
    modifier: modifier.default(0),
    label: z.string().trim().max(60).default(''),
    mode,
    secret: z.boolean().default(false),
  }),
  z.object({ kind: z.literal('attribute'), attribute, reason: z.string().trim().max(60).optional(), ...test }),
  z.object({ kind: z.literal('investigate'), id, attribute, ...test }),
  z.object({ kind: z.literal('stealth'), id, ...test }),
  z.object({
    kind: z.literal('attack'),
    attackType: z.enum(['melee', 'ranged']),
    targetId,
    ...test,
  }),
  z.object({ kind: z.literal('move') }),
  z.object({ kind: z.literal('travel') }),
  z.object({ kind: z.literal('rest') }),
  z.object({ kind: z.literal('item'), itemId: id }),
  z.object({
    kind: z.literal('opposed'),
    attackerName: name,
    attackerBonus: modifier.default(0),
    defenderName: name,
    defenderBonus: modifier.default(0),
  }),
  z.object({ kind: z.literal('vitals'), field: z.enum(['hp', 'enr']), delta: z.number().int().min(-100).max(100) }),
  z.object({ kind: z.literal('point'), point: z.enum(['stylePoint', 'creativityPoint']) }),
  z.object({ kind: z.literal('catchphrase'), attribute: attribute.optional() }),
  z.object({ kind: z.literal('reveal') }),
  z.object({ kind: z.literal('skill'), skillId: id, targetId }),
  z.object({ kind: z.literal('levelUp'), increases: z.partialRecord(attribute, z.number().int().min(1).max(25)) }),
  z.object({ kind: z.literal('projectile'), itemId: id.nullable() }),
  z.object({ kind: z.literal('equip'), ...bagEntry }),
  z.object({ kind: z.literal('unequip'), slot }),
  z.object({
    kind: z.literal('addItem'),
    name,
    weight: z.number().min(0).max(10000),
    type: z.enum(['weapon', 'armor', 'shield', 'accessory', 'consumable', 'misc']),
  }),
  z.object({ kind: z.literal('setQuantity'), ...bagEntry, quantity: amount }),
  z.object({ kind: z.literal('dropItem'), ...bagEntry }),
  z.object({ kind: z.literal('buy'), itemId: id }),
  z.object({ kind: z.literal('sell'), ...bagEntry }),
  z.object({ kind: z.literal('modifyWeapon'), modificationId: id.nullable() }),
])

export const playerActionMessageSchema = z.object({
  type: z.literal('player_action'),
  data: playerActionSchema,
})

export type PlayerAction = z.infer<typeof playerActionSchema>
export type PlayerActionInput = z.input<typeof playerActionSchema>

export interface RollCard {
  rollerName: string
  diceType: string
  result: number
  raw: number[]
  modifier: number
  classification?: RollClass
  targetName?: string
  targetId?: string | number
  note?: string
}

export interface ActionLine {
  text: string
  roll?: RollCard
}

export interface RestReport {
  d20: number
  label: string
  summary: string
  duration: string
  mind: string[]
  hp: number
  enr: number
}

export interface ActionReport {
  lines: ActionLine[]
  rest?: RestReport
}
