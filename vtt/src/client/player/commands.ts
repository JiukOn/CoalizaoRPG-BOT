import { AJUDA_DOS_COMANDOS_DO_BOT, lerComandoDoBot, MAX_TEXTO_DO_COMANDO, type ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'

const ROLL = /^\/(r|roll|gmroll|blind)\s+(\d*)d(4|20)\s*([+-]\s*\d+)?(?:\s+(.+))?$/i
const OPPOSED = /^\/(?:oposto|opposed)\s+(.+?)(?:\s+([+-]?\d+))?\s+vs\s+(.+?)(?:\s+([+-]?\d+))?$/i

export const COMMAND_HELP = [
  '**Comandos da conversa**',
  '**/r 1d20+3 [Percepção]** rola dados, de 1 a 10 por vez, só d20 e d4.',
  '**/gmroll 1d20+3 Percepção** rola em segredo, e só o Mestre vê o resultado.',
  '**/oposto Aurelio +3 vs Mutante +1** compara dois testes.',
  '**/w Mestre Achei a chave** manda um sussurro.',
  '**/clear** limpa o seu histórico, e **/ping** mede a conexão.',
  AJUDA_DOS_COMANDOS_DO_BOT,
].join('\n')

export function askBot(command: ComandoDoBot, send: (command: ComandoDoBot) => boolean): string {
  if (command.texto.length > MAX_TEXTO_DO_COMANDO) return `Sua mensagem passa de ${MAX_TEXTO_DO_COMANDO} letras. Encurte um pouco.`
  if (!send(command)) return 'Sem conexão com a mesa. Tente de novo quando ela voltar.'
  return command.comando === 'oraculo' ? 'O Oráculo está pensando. A resposta aparece aqui.' : ''
}

export { lerComandoDoBot as parseBotCommand }

const toNumber = (text: string | undefined) => Number((text ?? '0').replace(/\s/g, '')) || 0

export function parseActionCommand(text: string): PlayerActionInput | null {
  const roll = ROLL.exec(text.trim())
  if (roll) {
    const [, command = '', count, sides, modifier, label = ''] = roll
    return {
      kind: 'roll',
      count: Math.min(10, Math.max(1, Number(count || 1))),
      sides: sides === '4' ? 4 : 20,
      modifier: Math.max(-100, Math.min(100, toNumber(modifier))),
      label: label.replace(/^\[(.*)\]$/, '$1').trim().slice(0, 60),
      secret: /^(gmroll|blind)$/i.test(command),
    }
  }
  const opposed = OPPOSED.exec(text.trim())
  if (!opposed) return null
  const [, attackerName = '', attackerBonus, defenderName = '', defenderBonus] = opposed
  return { kind: 'opposed', attackerName, attackerBonus: toNumber(attackerBonus), defenderName, defenderBonus: toNumber(defenderBonus) }
}
