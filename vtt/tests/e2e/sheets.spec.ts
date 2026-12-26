import { cifrarAviso, textoDoAviso } from '@coalizao/compartilhado/ligacao.ts'
import { expect, test } from '@playwright/test'
import { RepositorioFichas } from '../../../src/sheets/repositorio.ts'
import { abrirArmazenamento } from '../../../src/storage/index.ts'
import { LigacoesVtt } from '../../../src/vtt/ligacoes.ts'
import { PlanilhaFalsa } from '../../../tests/planilhaFalsa.ts'
import { DISCORD_LINK } from './discordLink.ts'
import { addToTable, goToSection, openMasterTable } from './table.ts'

const TAB = 'Aurelio Calopsittus'
const quiet = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }

test('a ficha muda na planilha e no VTT, e só depois que o Mestre liga e decide', async ({ page }) => {
  const sheet = new PlanilhaFalsa().criar(TAB, { E3: 1, E5: 777, H1: 'Penas', A29: 'Pedra da Lua (2)' })
  const data = abrirArmazenamento(':memory:')
  const table = { ...DISCORD_LINK, guildId: 'g', canalId: 'c', criadoPor: 'm' }
  data.mesas.guardar(table)
  const notice = textoDoAviso(table.nome, cifrarAviso(table, 'http://localhost:3001'))
  const bot = new LigacoesVtt({
    mesas: data.mesas,
    log: quiet,
    buscar: async () => Response.json({ content: notice }),
    conferirMs: 200,
    enderecoValido: () => true,
    fichas: { pares: data.fichasVtt, auditoria: data.auditoria, repositorio: () => new RepositorioFichas(sheet), lerMs: 300, juntarMs: 50 },
  })
  try {
    await openMasterTable(page)
    await addToTable(page, 'Personagens', TAB)
    bot.iniciar()
    await goToSection(page, 'Servidor')
    await page.getByLabel('Herói do VTT').selectOption({ label: TAB })
    await expect(page.getByLabel('Aba da planilha')).toHaveValue(TAB)
    await page.getByRole('button', { name: 'Ligar ficha', exact: true }).click()
    await expect(page.getByText(/diferenças para você decidir/)).toBeVisible()
    expect(sheet.gravacoes).toBe(0)
    await page.locator('section', { hasText: 'Fichas da planilha' }).screenshot({ path: test.info().outputPath('diferencas.png') })

    await page.getByRole('button', { name: /^Dinheiro: usar o valor da planilha/ }).click()
    await page.getByRole('button', { name: /^Item Pedra da Lua: usar o valor da planilha/ }).click()
    await expect(page.getByRole('button', { name: /^Dinheiro/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Item Pedra da Lua/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'Usar tudo do VTT' }).click()
    await expect(page.getByText('Trocando mudanças sozinha.')).toBeVisible()
    expect(Number(sheet.ver(TAB, 'C19'))).toBeGreaterThan(0)
    expect(sheet.ver(TAB, 'E5')).toBe(777)

    const hero = () => page.evaluate(name => (JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]') as { name: string, surname?: string, money?: number, inventory?: { name: string, quantity: number }[] }[]).find(being => `${being.name} ${being.surname ?? ''}`.trim() === name), TAB)
    await expect.poll(async () => (await hero())?.money).toBe(777)
    expect((await hero())?.inventory).toContainEqual(expect.objectContaining({ name: 'Pedra da Lua', quantity: 2 }))

    sheet.por(TAB, 'E5', 900)
    await expect.poll(async () => (await hero())?.money).toBe(900)

    await goToSection(page, 'Mapa')
    await page.evaluate(() => {
      const being = JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0]
      window.dispatchEvent(new CustomEvent('vtp:token_move', { detail: { data: { id: being.tableId, changes: { money: 850, credits: 850, ouris: 850 } } } }))
    })
    await expect.poll(() => sheet.ver(TAB, 'E5')).toBe(850)

    await page.reload()
    sheet.por(TAB, 'E5', 860)
    await expect.poll(async () => (await hero())?.money).toBe(860)
    const writes = sheet.gravacoes
    await page.waitForTimeout(1500)
    expect(sheet.gravacoes).toBe(writes)
  } finally {
    bot.parar()
    data.fechar()
  }
})
