import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const programs = [
  ['src/server/index.ts'],
  ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)],
].map(args => spawn(process.execPath, args, { cwd: root, stdio: 'inherit' }))

function stop(code: number | null) {
  for (const program of programs) program.kill()
  process.exitCode = code ?? 0
}

for (const program of programs) program.once('exit', stop)
process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
