import { cifrarAviso, textoDoAviso } from '@coalizao/compartilhado/ligacao.ts'
import type { OrdemDeCombate } from '@coalizao/compartilhado/mensagens.ts'
import { expect, test } from '@playwright/test'
import { painelDaMesa } from '../../../src/bot/iniciativaDaMesa.ts'
import { abrirArmazenamento } from '../../../src/storage/index.ts'
import { LigacoesVtt } from '../../../src/vtt/ligacoes.ts'
import { calado } from '../../../tests/servicosFalsos.ts'
import { DISCORD_LINK } from './discordLink.ts'
import { addToTable, goToSection, openMasterTable } from './table.ts'

const HERO = 'Aurelio Calopsittus'

test('o combate é um só no VTT e no Discord', async ({ page }) => {
  const data = abrirArmazenamento(':memory:')
  const table = { ...DISCORD_LINK, guildId: 'g1', canalId: 'c1', criadoPor: 'mestre' }
  data.mesas.guardar(table)
  const notice = textoDoAviso(table.nome, cifrarAviso(table, 'http://localhost:3001'))
  const posts: { method: string, text: string }[] = []
  const bot = new LigacoesVtt({
    mesas: data.mesas,
    log: calado,
    buscar: async (_url, init) => {
      if (init?.method === 'GET') return Response.json({ content: notice })
      posts.push({ method: init!.method!, text: String(init!.body ?? '') })
      return Response.json({ id: String(posts.length) })
    },
    conferirMs: 200,
    juntarMs: 20,
    enderecoValido: () => true,
    desenhar: (mesa, battle, options) => painelDaMesa(mesa, battle, data.mesas, options),
  })
  const here = () => bot.doCanal('g1', 'c1')
  const order = async (command: OrdemDeCombate) => {
    const answer = await here()!.ligacao.mandarNoCombate(command)
    expect(answer?.falhou, answer?.texto).toBeUndefined()
    return answer!
  }
  try {
    await openMasterTable(page)
    await addToTable(page, 'Personagens', HERO)
    await addToTable(page, 'Personagens', 'Ravi')
    bot.iniciar()
    await expect.poll(() => here()?.combate).toBeNull()

    await order({ acao: 'iniciar' })
    await expect.poll(() => here()?.combate?.participantes.length).toBe(2)
    const life = () => here()!.combate!.participantes.find(({ nome }) => nome.startsWith('Ravi'))!
    const { nome, vida } = life()
    await Promise.all([
      order({ acao: 'dano', alvo: nome, valor: 2, tipo: 'direto' }),
      order({ acao: 'dano', alvo: nome, valor: 1, tipo: 'direto' }),
    ])
    await expect.poll(() => life().vida?.atual).toBe(Math.max(0, vida!.atual - 3))
    await order({ acao: 'efeito', alvo: nome, efeito: 'Medo', turnos: 5, remover: false })
    const seated = () => page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities')!) as { name: string, hp: number, effects?: { id: string }[] }[])
    await expect.poll(async () => (await seated()).find(({ name }) => name.startsWith('Ravi'))?.effects?.map(({ id }) => id)).toContain('fear')

    await order({ acao: 'proximo', rodada: 1, vez: 0 })
    await expect.poll(() => here()?.combate?.vez).toBe(1)
    expect((await here()!.ligacao.mandarNoCombate({ acao: 'proximo', rodada: 1, vez: 0 }))?.falhou).toBe(true)
    await goToSection(page, 'Mapa')
    await page.getByRole('toolbar', { name: 'Painéis da mesa' }).getByRole('button', { name: /Iniciativa/ }).click()
    await page.getByRole('button', { name: 'Próximo' }).first().click()
    await expect.poll(() => here()?.combate?.rodada).toBe(2)
    expect((await order({ acao: 'detalhes' })).texto).toContain('Medo')
    await order({ acao: 'remover', alvo: nome })
    await expect.poll(() => here()?.combate?.participantes.length).toBe(1)
    await order({ acao: 'encerrar' })
    await expect.poll(() => here()?.combate).toBeNull()
    await expect.poll(() => posts.at(-1)?.text).toContain('Combate encerrado')
    expect(posts.some(({ method, text }) => method === 'POST' && text.includes('Rodada 2'))).toBe(true)
  } finally {
    bot.parar()
    data.fechar()
  }
})
