import type { PedidoDeCombate } from '@coalizao/compartilhado/mensagens.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useServer } from '../connection/useServer.ts'
import { obeyDiscord, type BattleAnswer, type BattleTable } from './discordBattle.ts'

export function useDiscordBattle(table: BattleTable) {
  const { answerBattle } = useServer()
  const latest = useRef(table)
  useLayoutEffect(() => { latest.current = table })

  useEffect(() => {
    const follow = (event: Event) => {
      const { pedido, ordem } = (event as CustomEvent<PedidoDeCombate>).detail
      let answer: BattleAnswer = { texto: 'O VTT não conseguiu fazer isso agora.', falhou: true }
      try {
        flushSync(() => { answer = obeyDiscord(ordem, latest.current) })
      } catch (error) {
        console.error('Não consegui atender o pedido do Discord:', error)
      }
      answerBattle({ type: 'bot_combate_feito', pedido, ...answer })
    }
    window.addEventListener('vtp:bot_combate_pedir', follow)
    return () => window.removeEventListener('vtp:bot_combate_pedir', follow)
  }, [answerBattle])
}
