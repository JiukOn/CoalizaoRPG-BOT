import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cifrarAviso, textoDoAviso } from '@coalizao/compartilhado/ligacao.ts'
import { expect, test } from '@playwright/test'
import { abrirArmazenamento } from '../../../src/storage/index.ts'
import { CopiasDaCampanha } from '../../../src/vtt/copias.ts'
import { LigacoesVtt } from '../../../src/vtt/ligacoes.ts'
import { calado } from '../../../tests/servicosFalsos.ts'
import { DISCORD_LINK } from './discordLink.ts'
import { goToSection, openSavedTable } from './table.ts'

test('a campanha é copiada para a nuvem e volta como arquivo', async ({ page }) => {
  const data = abrirArmazenamento(':memory:')
  const table = { ...DISCORD_LINK, guildId: 'g1', canalId: 'c1', criadoPor: 'mestre' }
  data.mesas.guardar(table)
  const notice = textoDoAviso(table.nome, cifrarAviso(table, 'http://localhost:3001'))
  const folder = mkdtempSync(join(tmpdir(), 'copias-'))
  const copies = new CopiasDaCampanha(folder)
  const bot = new LigacoesVtt({
    mesas: data.mesas,
    log: calado,
    buscar: async () => Response.json({ content: notice, id: '1' }),
    conferirMs: 200,
    juntarMs: 20,
    enderecoValido: () => true,
    copias: { copias: copies, comecarMs: 3_000 },
  })
  try {
    await openSavedTable(page)
    await expect.poll(() => page.evaluate(() => localStorage.getItem('vtp-sync-token')), { timeout: 15_000 }).not.toBeNull()
    bot.iniciar()
    await expect.poll(() => copies.listar('g1').length, { timeout: 20_000 }).toBe(1)
    await goToSection(page, 'Servidor')
    await expect(page.getByText('Última cópia da campanha na nuvem')).toBeVisible()
    await page.screenshot({ path: 'test-results/copia.png' })
    expect(await bot.copiaDe(table.mesa)!.enviar(copies.listar('g1')[0]!)).toMatch(/^da-nuvem_\d{14}\.coalizao$/)
  } finally {
    bot.parar()
    data.fechar()
    rmSync(folder, { recursive: true, force: true })
  }
})
