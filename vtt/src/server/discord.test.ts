import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { decifrarAviso, escreverCodigo, novaChave, type Pareamento } from '@coalizao/compartilhado/ligacao.ts'
import { createDiscord } from './discord.ts'

const link: Pareamento = {
  mesa: 'mesa-de-teste', nome: 'Quinta', webhookId: '123456', webhookToken: 'a'.repeat(60), mensagemId: '654321', chave: novaChave(),
}
const ADDRESS = 'https://mesa-de-teste.trycloudflare.com'
let folder: string

beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'vtt-discord-')) })
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

function setup(answers: number[] = []) {
  const notices: (string | null | undefined)[] = []
  const request = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const status = answers.shift() ?? 200
    if (status === 200) notices.push(decifrarAviso(link, JSON.parse(String(init?.body)).content)?.endereco)
    return new Response('{}', { status })
  })
  const open = () => createDiscord({ file: join(folder, 'discord.json'), onChange: () => {}, request: request as typeof fetch, retries: [5] })
  return { notices, request, open }
}

describe('ligação com o Discord', () => {
  it('avisa cada endereço novo, cifrado, e lembra da ligação ao reabrir', async () => {
    const { notices, request, open } = setup()
    const discord = open()
    discord.announce(ADDRESS)
    expect(discord.pair('qualquer coisa')).toBe(false)
    expect(discord.status()).toMatchObject({ isPaired: false, problem: expect.stringContaining('/mesa conectar') })
    expect(discord.pair(escreverCodigo(link))).toBe(true)
    await vi.waitFor(() => expect(notices).toEqual([ADDRESS]))
    expect(String(request.mock.calls[0]![0])).toBe(`https://discord.com/api/v10/webhooks/123456/${link.webhookToken}/messages/654321`)
    expect(String(request.mock.calls[0]![1]!.body)).not.toContain('trycloudflare')

    const again = open()
    expect(again.status()).toEqual({ isPaired: true, opensInternet: true, name: 'Quinta' })
    again.announce('https://outra.trycloudflare.com')
    await vi.waitFor(() => expect(notices).toHaveLength(2))
    await again.close()
    expect(notices.at(-1)).toBeNull()
  })

  it('insiste quando o Discord falha e para quando o aviso foi apagado', async () => {
    const { notices, request, open } = setup([500, 500, 200, 404])
    const discord = open()
    discord.pair(escreverCodigo(link))
    discord.announce(ADDRESS)
    await vi.waitFor(() => expect(notices).toEqual([ADDRESS]))
    expect(discord.status().problem).toBeUndefined()
    discord.announce(null)
    await vi.waitFor(() => expect(discord.status().problem).toContain('apagado'))
    expect(request).toHaveBeenCalledTimes(4)
    discord.unpair()
    expect(open().status().isPaired).toBe(false)
  })
})
