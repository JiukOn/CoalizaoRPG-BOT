import { setTimeout as wait } from 'node:timers/promises'
import { AvisoPerdido, DiscordOcupado, lerCodigo, publicarAviso, type Buscar } from '@coalizao/compartilhado/ligacao.ts'
import type { DiscordStatus } from '../protocol/discord.ts'
import { describeError, log } from './log.ts'
import { readPairing, savePairing, type Pairing } from './pairing.ts'

const RETRIES_MS = [3000, 10_000, 30_000, 60_000]
const GOODBYE_MS = 1500
const WRONG_CODE = 'Não entendi esse código. Copie de novo a resposta de /mesa conectar, no Discord.'
const LOST = 'O aviso desta mesa foi apagado no Discord. Use /mesa conectar de novo e cole o código novo.'
const UNREACHABLE = 'Não consegui avisar o Discord. Vou tentar de novo sozinho.'

interface Setup {
  file: string
  onChange: () => void
  request?: Buscar
  retries?: number[]
}

export type Discord = ReturnType<typeof createDiscord>

export function createDiscord({ file, onChange, request = fetch, retries = RETRIES_MS }: Setup) {
  let pairing = readPairing(file)
  let problem = ''
  let wanted: string | null | undefined
  let sent: string | null | undefined
  let current: AbortController | null = null
  let pause: AbortController | null = null

  const report = (text: string) => {
    if (text === problem) return
    problem = text
    onChange()
  }

  const publish = async (link: Pairing['link'], signal: AbortSignal) => {
    for (let tries = 0; !signal.aborted && wanted !== undefined && wanted !== sent; tries++) {
      const address = wanted
      try {
        await publicarAviso(link, address, request)
        if (signal.aborted) return
        sent = address
        report('')
      } catch (error) {
        if (signal.aborted) return
        log('warn', `Aviso ao Discord: ${describeError(error)}`)
        if (error instanceof AvisoPerdido) return report(LOST)
        report(UNREACHABLE)
        const isBusy = error instanceof DiscordOcupado
        pause = new AbortController()
        const signals = isBusy ? [signal] : [signal, pause.signal]
        await wait(isBusy ? error.esperaMs : retries[Math.min(tries, retries.length - 1)], undefined, { signal: AbortSignal.any(signals), ref: false }).catch(() => {})
      }
    }
  }

  const deliver = () => {
    if (!pairing || current || wanted === undefined || wanted === sent) return
    const attempt = new AbortController()
    current = attempt
    void publish(pairing.link, attempt.signal).finally(() => {
      if (current !== attempt) return
      current = null
      if (problem !== LOST) deliver()
    })
  }

  const forgetDelivery = () => {
    current?.abort()
    current = null
    sent = undefined
    problem = ''
  }

  const change = (next: Pairing | null) => {
    pairing = next
    savePairing(file, next)
    onChange()
  }

  return {
    link: () => pairing?.link ?? null,

    status: (): Omit<DiscordStatus, 'isBotHere'> => ({
      isPaired: pairing !== null,
      opensInternet: pairing?.opensInternet ?? false,
      ...(pairing && { name: pairing.link.nome }),
      ...(problem && { problem }),
    }),

    pair(code: string): boolean {
      const link = lerCodigo(code)
      if (!link) {
        report(WRONG_CODE)
        return false
      }
      forgetDelivery()
      change({ link, opensInternet: pairing?.opensInternet ?? true })
      log('info', `Mesa ligada ao Discord como ${link.nome}.`)
      deliver()
      return true
    },

    unpair() {
      if (!pairing) return
      const { link } = pairing
      forgetDelivery()
      change(null)
      void publicarAviso(link, null, request).catch(() => {})
    },

    setOpensInternet(opensInternet: boolean) {
      if (pairing) change({ ...pairing, opensInternet })
    },

    announce(address: string | null) {
      if (address !== wanted) pause?.abort()
      wanted = address
      deliver()
    },

    async close() {
      if (!pairing || !wanted) return
      forgetDelivery()
      wanted = undefined
      await Promise.race([publicarAviso(pairing.link, null, request).catch(() => {}), wait(GOODBYE_MS)])
    },
  }
}
