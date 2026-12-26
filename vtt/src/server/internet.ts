import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { InternetStatus } from '../protocol/internet.ts'
import { describeError, log } from './log.ts'
import { prepareProgram } from './tunnelProgram.ts'

const OPEN_TIMEOUT_MS = 45_000
const CHECK_MS = 30_000
const CHECK_TIMEOUT_MS = 10_000
const MAX_MISSES = 3
const RETRIES_MS = [1000, 5000, 15_000, 30_000, 60_000]
const TUNNEL_RETRIES = 8
const ADDRESS = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/
const CONNECTED = /Registered tunnel connection/
const FAILED = 'Não consegui abrir a mesa para a internet. Confira a sua conexão e tente de novo.'
const DROPPED = 'O link da internet caiu. Estou criando outro.'

interface Setup {
  port: number
  folder: string
  onChange: (status: InternetStatus) => void
  prepare?: (folder: string, signal: AbortSignal) => Promise<string>
  isReachable?: (address: string) => Promise<boolean>
  timeout?: number
  checkEvery?: number
  retries?: number[]
}

export interface Internet {
  status: () => InternetStatus
  open: () => Promise<void>
  close: () => void
}

async function answersFromOutside(address: string): Promise<boolean> {
  try {
    const { ok } = await fetch(`${address}/api/status`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
    return ok
  } catch {
    return true
  }
}

export function createInternet({
  port, folder, onChange, prepare = prepareProgram, isReachable = answersFromOutside,
  timeout = OPEN_TIMEOUT_MS, checkEvery = CHECK_MS, retries = RETRIES_MS,
}: Setup): Internet {
  let status: InternetStatus = { state: 'closed' }
  let attempt: AbortController | null = null

  const change = (next: InternetStatus) => {
    status = next
    onChange(next)
  }

  const holdTunnel = (program: string, signal: AbortSignal, onOpen: (address: string) => void) => new Promise<never>((_resolve, reject) => {
    const config = join(folder, 'tunel.yml')
    writeFileSync(config, '{}\n')
    const child: ChildProcess = spawn(program, [
      'tunnel', '--no-autoupdate', '--config', config, '--retries', String(TUNNEL_RETRIES), '--url', `http://127.0.0.1:${port}`,
    ], { stdio: ['ignore', 'ignore', 'pipe'] })
    const timer = setTimeout(() => stop(new Error('O túnel demorou demais para abrir.')), timeout)
    let checks: ReturnType<typeof setInterval> | undefined
    let output = ''
    let misses = 0
    let isOpen = false

    const kill = () => { child.kill() }
    const cancel = () => stop(new Error('cancelado'))
    const stop = (error: Error) => {
      clearTimeout(timer)
      clearInterval(checks)
      process.off('exit', kill)
      signal.removeEventListener('abort', cancel)
      kill()
      reject(error)
    }
    const check = async (address: string) => {
      misses = await isReachable(address) ? 0 : misses + 1
      if (misses >= MAX_MISSES) stop(new Error('O link parou de responder.'))
    }

    process.once('exit', kill)
    signal.addEventListener('abort', cancel)
    child.once('error', stop)
    child.once('exit', code => stop(new Error(`O túnel fechou com o código ${code}.\n${output}`)))
    child.stderr!.on('data', data => {
      output = `${output}${data}`.slice(-8000)
      const address = ADDRESS.exec(output)?.[0]
      if (isOpen || !address || !CONNECTED.test(output) || signal.aborted) return
      isOpen = true
      clearTimeout(timer)
      checks = setInterval(() => { void check(address) }, checkEvery)
      onOpen(address)
    })
  })

  const keepOpen = async (signal: AbortSignal) => {
    let lastAddress = ''
    let tries = 0
    const announce = (address: string) => {
      tries = 0
      log('info', `Mesa aberta para a internet em ${address}`)
      change({ state: 'open', address, ...(lastAddress && lastAddress !== address && { isReplaced: true }) })
      lastAddress = address
    }

    while (!signal.aborted) {
      try {
        const program = await prepare(folder, signal)
        signal.throwIfAborted()
        await holdTunnel(program, signal, announce)
      } catch (error) {
        if (signal.aborted) return
        log('error', `Mesa na internet: ${describeError(error)}`)
        if (!lastAddress) throw error
        if (status.state === 'open') change({ state: 'opening', message: DROPPED })
        await wait(retries[Math.min(tries, retries.length - 1)], undefined, { signal }).catch(() => {})
        tries += 1
      }
    }
  }

  return {
    status: () => status,

    async open() {
      if (attempt) return
      const current = new AbortController()
      attempt = current
      change({ state: 'opening' })
      try {
        mkdirSync(folder, { recursive: true })
        await keepOpen(current.signal)
      } catch {
        if (current.signal.aborted) return
        attempt = null
        change({ state: 'failed', message: FAILED })
      }
    },

    close() {
      attempt?.abort()
      attempt = null
      if (status.state !== 'closed') change({ state: 'closed' })
    },
  }
}
