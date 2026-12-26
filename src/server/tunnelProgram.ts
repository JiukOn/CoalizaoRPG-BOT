import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { log } from './log.ts'

const VERSION = '2026.12.2'
const SOURCE = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}`
const PROGRAMS: Record<string, { file: string, sha256: string }> = {
  'win32-x64': { file: 'cloudflared-windows-amd64.exe', sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264' },
  'win32-arm64': { file: 'cloudflared-windows-amd64.exe', sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264' },
  'linux-x64': { file: 'cloudflared-linux-amd64', sha256: '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2' },
  'linux-arm64': { file: 'cloudflared-linux-arm64', sha256: '4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947' },
  'darwin-x64': { file: 'cloudflared-darwin-amd64.tgz', sha256: '9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7' },
  'darwin-arm64': { file: 'cloudflared-darwin-arm64.tgz', sha256: 'fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082' },
}

const run = promisify(execFile)

async function isGenuine(path: string, sha256: string): Promise<boolean> {
  const content = await readFile(path).catch(() => null)
  return content !== null && createHash('sha256').update(content).digest('hex') === sha256
}

export async function prepareProgram(folder: string, signal: AbortSignal): Promise<string> {
  const program = PROGRAMS[`${process.platform}-${process.arch}`]
  if (!program) throw new Error(`O túnel não funciona neste sistema (${process.platform} ${process.arch}).`)
  const { file, sha256 } = program
  const path = join(folder, `cloudflared-${VERSION}${process.platform === 'win32' ? '.exe' : ''}`)
  if (await isGenuine(path, sha256)) return path

  log('info', 'Baixando o programa de túnel da Cloudflare. Só acontece na primeira vez.')
  const response = await fetch(`${SOURCE}/${file}`, { signal })
  if (!response.ok) throw new Error(`O download do túnel respondeu ${response.status}.`)
  const download = join(folder, 'download')
  const isPacked = file.endsWith('.tgz')
  await writeFile(isPacked ? `${download}.tgz` : download, Buffer.from(await response.arrayBuffer()), { signal })
  if (isPacked) {
    await run('tar', ['-xzf', `${download}.tgz`, '-C', folder, 'cloudflared'])
    await rename(join(folder, 'cloudflared'), download)
    await rm(`${download}.tgz`)
  }
  if (!await isGenuine(download, sha256)) {
    await rm(download, { force: true })
    throw new Error('O programa de túnel baixado não é o original da Cloudflare.')
  }
  await chmod(download, 0o755)
  await rename(download, path)
  return path
}
