import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { createInternet } from './internet.ts'
import { openLog } from './log.ts'
import { readPairing } from './pairing.ts'
import { LOGS, PAIRING, ROOT, TUNNEL } from './paths.ts'
import { superviseServer } from './supervisor.ts'

const DEFAULT_PORT = '5173'
const OPENERS: Partial<Record<NodeJS.Platform, [string, string[]]>> = {
  win32: ['cmd', ['/c', 'start', '']],
  darwin: ['open', []],
}

const port = process.env.PORT ??= DEFAULT_PORT
const address = `http://localhost:${port}`

function openBrowser() {
  const [program, args] = OPENERS[process.platform] ?? ['xdg-open', []]
  spawn(program, [...args, address], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}

async function waitForTable() {
  const isReady = await fetch(`${address}/api/status`).then(({ ok }) => ok, () => false)
  if (isReady) return
  await new Promise(resolve => setTimeout(resolve, 200))
  await waitForTable()
}

process.chdir(ROOT)
openLog(LOGS)
console.log('Preparando a mesa...')
await build({ logLevel: 'warn' })
const server = superviseServer({
  program: fileURLToPath(new URL('./index.ts', import.meta.url)),
  openInternet: onChange => createInternet({ port: Number(port), folder: TUNNEL, onChange }),
  opensInternet: readPairing(PAIRING)?.opensInternet,
  onEnd: code => process.exit(code),
})
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, server.stop)
await waitForTable()
console.log(`A mesa está aberta em ${address}`)
if (process.argv.includes('--open')) openBrowser()
