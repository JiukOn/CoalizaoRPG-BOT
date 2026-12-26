import { rollDice } from './dice.ts'

interface Side {
  name: string
  bonus: number
}

export function rollOpposed(attacker: Side, defender: Side) {
  const roll = ({ name, bonus }: Side) => {
    const [die] = rollDice(1, 20) as [number]
    return { name, bonus, die, total: die + bonus }
  }
  const first = roll(attacker)
  const second = roll(defender)
  const margin = first.total - second.total
  if (margin === 0) return { attacker: first, defender: second, margin, winner: null, message: `**Empate.** Os dois somaram ${first.total}.` }
  const [winner, loser] = margin > 0 ? [first, second] : [second, first]
  return {
    attacker: first,
    defender: second,
    margin,
    winner: winner.name,
    message: `**${winner.name}** venceu a disputa contra **${loser.name}** por ${Math.abs(margin)}.`,
  }
}
