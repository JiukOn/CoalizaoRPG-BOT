import { cifrarAviso, textoDoAviso } from '@coalizao/compartilhado/ligacao.ts'
import { expect, test } from '@playwright/test'
import { desenhoDaSessao } from '../../../src/bot/sessaoDaMesa.ts'
import { abrirArmazenamento } from '../../../src/storage/index.ts'
import { LigacoesVtt } from '../../../src/vtt/ligacoes.ts'
import { calado } from '../../../tests/servicosFalsos.ts'
import { DISCORD_LINK } from './discordLink.ts'
import { openMasterTable, openTool } from './table.ts'

test('a sessão aparece no Discord e o Mestre conta a história', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vtt_campaign_quests', JSON.stringify([{ id: 'q1', title: 'Missão antiga', status: 'active', objectives: [] }]))
  })
  const data = abrirArmazenamento(':memory:')
  const table = { ...DISCORD_LINK, guildId: 'g1', canalId: 'c1', criadoPor: 'mestre' }
  data.mesas.guardar(table)
  const notice = textoDoAviso(table.nome, cifrarAviso(table, 'http://localhost:3001'))
  const posts: string[] = []
  const bot = new LigacoesVtt({
    mesas: data.mesas,
    log: calado,
    buscar: async (_url, init) => {
      if (init?.method === 'GET') return Response.json({ content: notice })
      posts.push(String(init!.body ?? init!.method))
      return Response.json({ id: String(posts.length) })
    },
    conferirMs: 200,
    juntarMs: 20,
    enderecoValido: () => true,
    sessao: { sessoes: data.sessoes, desenho: desenhoDaSessao, fecharMs: 300 },
  })
  const all = () => posts.join('\n')
  try {
    await openMasterTable(page)
    bot.iniciar()
    await expect.poll(all).toContain('Mesa aberta')

    await openTool(page, 'Narrativa', 'Quadro de missões')
    const quests = page.getByRole('dialog', { name: 'Quadro de missões' })
    await quests.getByRole('button', { name: 'Nova missão' }).click()
    await quests.getByLabel('Título').fill('Achar a ponte')
    await quests.getByRole('button', { name: 'Salvar' }).click()
    await expect.poll(all).toContain('Nova missão: Achar a ponte')
    expect(all()).not.toContain('Missão antiga')
    await page.keyboard.press('Escape')

    await openTool(page, 'Narrativa', 'Resumo da sessão')
    const recap = page.getByRole('dialog', { name: 'Resumo da sessão' })
    await recap.getByLabel('O que aconteceu na história').fill('O grupo atravessou o rio.')
    await page.screenshot({ path: 'test-results/resumo.png' })
    await recap.getByRole('button', { name: 'Publicar no Discord' }).click()
    await expect.poll(() => data.sessoes.contadas('g1')).toMatchObject([{ texto: 'O grupo atravessou o rio.' }])
    await expect.poll(all).toContain('O grupo atravessou o rio.')

    await page.goto('about:blank')
    await expect.poll(all).toContain('Fim da sessão')
    expect(posts.at(-1)).toContain('Achar a ponte')
  } finally {
    bot.parar()
    data.fechar()
  }
})
