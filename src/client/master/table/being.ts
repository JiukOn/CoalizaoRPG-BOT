import type { Entity } from '../../../rules/entity.ts'
import type { BagItem } from '../../../rules/equipment.ts'

export interface TableBeing extends Entity {
  tableId: number
  name: string | object
  enr?: number
  money?: number
  credits?: number
  inventory?: BagItem[]
}

type Changes = Partial<Entity> & Pick<TableBeing, 'enr' | 'money' | 'credits'>

export type UpdateBeing = (tableId: number, changes: Changes) => void
export type WriteLog = (message: string) => void
