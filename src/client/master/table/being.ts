import type { Entity } from '../../../rules/entity.ts'
import type { BagItem } from '../../../rules/equipment.ts'
import type { Token } from '../../../rules/vision.ts'

export interface TableBeing extends Entity {
  tableId: number
  name: string | object
  enr?: number
  initiative?: number
  money?: number
  credits?: number
  inventory?: BagItem[]
}

type Changes = Partial<Entity> & Pick<TableBeing, 'enr' | 'money' | 'credits'> & Pick<Token, 'visionRadius' | 'visionCone' | 'visionAngle'>

export type UpdateBeing = (tableId: number, changes: Changes) => void
export type WriteLog = (message: string) => void
