import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { createZip } from './zip.ts'

const EXTENSION = '.vttpack'
const toKb = (bytes: number) => Math.round(bytes / 10.24) / 100

function listFiles(folder: string, skip: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name)
    if (path === skip) return []
    return entry.isDirectory() ? listFiles(path, skip) : [path]
  })
}

export function createBackups(root: string) {
  const source = join(root, 'database')
  const target = join(source, 'saves', 'backups')

  return {
    create(campaignName = 'Campanha') {
      mkdirSync(target, { recursive: true })
      const files = ['infodata', 'saves'].flatMap(folder => listFiles(join(source, folder), target))
      const packed = createZip(files.map(file => ({ name: relative(source, file).split(sep).join('/'), data: readFileSync(file) })))
      const createdAt = new Date()
      const stamp = createdAt.toISOString().slice(0, 19).replace(/\D/g, '')
      const name = campaignName.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w-]+/g, '_').slice(0, 80) || 'Campanha'
      const path = join(target, `${name}_${stamp}${EXTENSION}`)
      writeFileSync(`${path}.tmp`, packed, { flush: true })
      renameSync(`${path}.tmp`, path)
      return {
        success: true,
        backup_file: relative(root, path),
        file_size_kb: toKb(packed.length),
        total_files_archived: files.length,
        created_at: createdAt.toISOString(),
      }
    },

    list() {
      mkdirSync(target, { recursive: true })
      return readdirSync(target)
        .filter(name => name.endsWith(EXTENSION))
        .map(filename => ({ filename, stat: statSync(join(target, filename)) }))
        .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
        .map(({ filename, stat }) => ({
          filename,
          path: relative(root, join(target, filename)),
          size_kb: toKb(stat.size),
          modified_at: stat.mtime.toLocaleString('pt-BR'),
        }))
    },
  }
}
