export function describeReward({ xp, money }: { xp: number, money: number }): string {
  const parts = [
    { amount: xp, text: `${Math.abs(xp)} de XP` },
    { amount: money, text: `${Math.abs(money).toLocaleString('pt-BR')} ₾` },
  ]
  const list = (isGain: boolean) => parts.filter(({ amount }) => (isGain ? amount > 0 : amount < 0)).map(({ text }) => text).join(' e ')
  const changes = [list(true) && `recebeu ${list(true)}`, list(false) && `perdeu ${list(false)}`].filter(Boolean)
  return `Você ${changes.join(' e ')}. Já está na sua ficha da planilha.`
}
