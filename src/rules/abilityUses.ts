import type { Entity } from './entity.ts'

export interface AbilityUse {
  cooldown?: number
  spent?: boolean
  said?: boolean
}

export type AbilityUses = Record<string, AbilityUse>

type MaybeEntity = Entity | null | undefined

export function getAbilityUse(entity: MaybeEntity, id: string): AbilityUse {
  return entity?.abilityUses?.[id] ?? {}
}

export function registerUse(entity: MaybeEntity, id: string, { cooldown = 0, singleUse = false }): AbilityUses | null {
  if (cooldown <= 0 && !singleUse) return null
  return { ...entity?.abilityUses, [id]: singleUse ? { spent: true } : { cooldown } }
}

export function releaseAbility(entity: MaybeEntity, id: string): AbilityUses {
  return Object.fromEntries(Object.entries(entity?.abilityUses ?? {}).filter(([key]) => key !== id))
}

export function passCooldowns(entity: MaybeEntity): AbilityUses | null {
  const uses = Object.entries(entity?.abilityUses ?? {})
  if (!uses.some(([, use]) => use.cooldown)) return null
  return Object.fromEntries(uses.flatMap(([id, use]) => {
    if (use.spent) return [[id, use]]
    const cooldown = (use.cooldown ?? 0) - 1
    if (use.said) return [[id, { said: true, ...(cooldown > 0 ? { cooldown } : {}) }]]
    return cooldown > 0 ? [[id, { cooldown }]] : []
  }))
}

export function finishCooldowns(entity: MaybeEntity): AbilityUses {
  return Object.fromEntries(Object.entries(entity?.abilityUses ?? {}).filter(([, use]) => use.spent))
}
