import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { InternetStatus } from '../protocol/internet.ts'
import { describeError, log } from './log.ts'
import { prepareProgram } from './tunnelProgram.ts'

const OPEN_TIMEOUT_MS = 45_000
const ADDRESS = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/
const CONNECTED = /Registered tunnel connection/
const FAILED = 'Não consegui abrir a mesa para a internet. Confira a sua conexão e tente de novo.'
const DROPPED = 'O link da internet caiu. Abra de novo e mande o link novo.'

interface Setup {
  port: number
  folder: string
  onChange: (status: InternetStatus) => void
  prepare?: (folder: string, signal: AbortSignal) => Promise<string>
  timeout?: number
}

export type Internet = ReturnType<typeof createInternet>

export function createInternet({ port, folder, onChange, prepare = prepareProgram, timeout = OPEN_TIMEOUT_MS }: Setup) {
  let status: InternetStatus = { state: 'closed' }
  let attempt: AbortController | null = null

  const change = (next: InternetStatus) => {
    status = next
    onChange(next)
  }

  const connect = (program: string, signal: AbortSignal) => new Promise<never>((_resolve, reject) => {
    const config = join(folder, 'tunel.yml')
    writeFileSync(config, '{}\n')
    const child: ChildProcess = spawn(program, ['tunnel', '--no-autoupdate', '--config', config, '--url', `http://127.0.0.1:${port}`], {
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    const timer = setTimeout(() => stop(new Error('O túnel demorou demais para abrir.')), timeout)
    let output = ''
    let isOpen = false

    const kill = () => { child.kill() }
    const stop = (error: Error) => {
      clearTimeout(timer)
      process.off('exit', kill)
      kill()
      reject(error)
    }
    process.once('exit', kill)
    signal.addEventListener('abort', () => stop(new Error('cancelado')), { once: true })
    child.once('error', stop)
    child.once('exit', code => stop(new Error(`O túnel fechou com o código ${code}.\n${output}`)))
    child.stderr!.on('data', data => {
      if (isOpen) return
      output = `${output}${data}`.slice(-8000)
      const address = ADDRESS.exec(output)?.[0]
      if (!address || !CONNECTED.test(output) || signal.aborted) return
      isOpen = true
      clearTimeout(timer)
      log('info', `Mesa aberta para a internet em ${address}`)
      change({ state: 'open', address })
    })
  })

  return {
    status: () => status,

    async open() {
      if (attempt) return
      const current = new AbortController()
      attempt = current
      change({ state: 'opening' })
      try {
        mkdirSync(folder, { recursive: true })
        const program = await prepare(folder, current.signal)
        current.signal.throwIfAborted()
        await connect(program, current.signal)
      } catch (error) {
        if (current.signal.aborted) return
        const wasOpen = status.state === 'open'
        attempt = null
        log('error', `Mesa na internet: ${describeError(error)}`)
        change({ state: 'failed', message: wasOpen ? DROPPED : FAILED })
      }
    },

    close() {
      attempt?.abort()
      attempt = null
      if (status.state !== 'closed') change({ state: 'closed' })
    },
  }
}

