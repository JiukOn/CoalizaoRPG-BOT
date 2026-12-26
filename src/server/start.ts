import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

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

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
console.log('Preparando a mesa...')
await build({ logLevel: 'warn' })
await import('../../server/src/index.js')
await waitForTable()
console.log(`A mesa está aberta em ${address}`)
if (process.argv.includes('--open')) openBrowser()
