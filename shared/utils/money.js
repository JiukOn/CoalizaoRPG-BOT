export const CURRENCY = '₾'

export function getMoney(entity) {
  return Number(entity?.money ?? entity?.credits ?? entity?.ouris) || 0
}

export function setMoney(amount) {
  return { money: amount, credits: amount, ouris: amount }
}

export function refusePrice(entity, name, cost) {
  const money = getMoney(entity)
  return money < cost ? `Dinheiro insuficiente: ${name} custa ${cost} ${CURRENCY}, e você tem ${money} ${CURRENCY}.` : ''
}
