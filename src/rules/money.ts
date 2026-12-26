export const CURRENCY = '₾'

export function getMoney(owner: object | null | undefined): number {
  const { money, credits, ouris } = (owner ?? {}) as Record<string, unknown>
  return Number(money ?? credits ?? ouris) || 0
}

export function setMoney(amount: number) {
  return { money: amount, credits: amount, ouris: amount }
}

export function refusePrice(owner: object | null | undefined, name: unknown, cost: number): string {
  const money = getMoney(owner)
  return money < cost ? `Dinheiro insuficiente: ${name} custa ${cost} ${CURRENCY}, e você tem ${money} ${CURRENCY}.` : ''
}
