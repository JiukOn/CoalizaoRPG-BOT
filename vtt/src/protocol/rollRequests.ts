import { z } from 'zod'
import { ATTRIBUTE_KEYS, type Attribute } from '../rules/attributes.ts'

export const MAX_DIFFICULTY = 60
export const MAX_REASON = 60

const id = z.string().max(80)

export const rollRequestSchema = z.object({
  type: z.literal('roll_request'),
  data: z.object({
    playerIds: z.array(id).max(20),
    attribute: z.enum(ATTRIBUTE_KEYS),
    mode: z.enum(['normal', 'advantage', 'disadvantage']),
    reason: z.string().trim().max(MAX_REASON),
    difficulty: z.number().int().min(1).max(MAX_DIFFICULTY).nullable(),
  }),
})

export const rollRequestCancelSchema = z.object({ type: z.literal('roll_request_cancel'), data: z.object({ id }) })

export const rollRequestAnswerSchema = z.object({ type: z.literal('roll_request_answer'), id, tendency: id.nullish() })

export type RollRequestInput = z.infer<typeof rollRequestSchema>['data']

export interface AskedRoll {
  id: string
  attribute: Attribute
  mode: RollRequestInput['mode']
  reason: string
}

export interface RollRequest extends AskedRoll {
  difficulty: number | null
  heroes: { id: string, name: string, total?: number, isSuccess?: boolean }[]
}
