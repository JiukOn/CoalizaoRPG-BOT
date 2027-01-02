import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLogins } from './logins.ts'

const DAY = 24 * 60 * 60_000
let folder: string
let file: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'vtt-logins-'))
  file = join(folder, 'logins.json')
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('logins guardados para quando o bot está fora', () => {
  it('reconhece quem já entrou, sem guardar a senha, e esquece a que deixou de valer', () => {
    let now = 0
    createLogins(file, () => now).remember('Ána', 'lua#2027', { character: 'Ana', account: 'conta' })
    expect(readFileSync(file, 'utf8')).not.toContain('lua#2027')

    const logins = createLogins(file, () => now)
    expect(logins.recall(' ana ', 'lua#2027')).toEqual({ character: 'Ana', account: 'conta' })
    expect(logins.recall('ana', 'outra')).toBeNull()
    expect(logins.recall('bruno', 'lua#2027')).toBeNull()
    now = 31 * DAY
    expect(logins.recall('ana', 'lua#2027')).toBeNull()
    now = 0
    logins.forget('ana', 'errada')
    expect(logins.recall('ana', 'lua#2027')).not.toBeNull()
    logins.forget('ana', 'lua#2027')
    expect(createLogins(file, () => now).recall('ana', 'lua#2027')).toBeNull()
  })

  it('desiste quando o bot não responde', async () => {
    const logins = createLogins(file, Date.now, 20)
    expect(await logins.ask(() => {})).toBeNull()
    const answer = logins.ask(request => logins.answer({ type: 'bot_login_feito', pedido: request, situacao: 'errado' }))
    expect(await answer).toMatchObject({ situacao: 'errado' })
  })
})
