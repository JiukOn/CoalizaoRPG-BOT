import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, goToSection, openSavedTable } from './table.ts'

const isSaved = (page: Page) => page.evaluate(() => (
  localStorage.getItem('vtp-sync-token') !== null && localStorage.getItem('vtp-sync-pending') === null
))

test('a campanha vive no servidor e abre em qualquer navegador', async ({ page, browser }) => {
  await openSavedTable(page)
  await expect.poll(() => isSaved(page), { timeout: 15_000 }).toBe(true)
  const firstToken = await page.evaluate(() => localStorage.getItem('vtp-sync-token'))
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Campanha')
  await page.getByPlaceholder(/Anotações secretas/).fill('Segredo do Mestre')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('vtp-sync-token'))).not.toBe(firstToken)
  await page.waitForTimeout(2000)
  await expect.poll(() => isSaved(page)).toBe(true)

  const otherBrowser = await browser.newContext()
  const other = await otherBrowser.newPage()
  await openSavedTable(other)
  expect(await countTokens(other)).toBe(1)
  await goToSection(other, 'Campanha')
  await expect(other.getByPlaceholder(/Anotações secretas/)).toHaveValue('Segredo do Mestre')

  await addToTable(other, 'NPCs', 'Aladin')
  const token = await page.evaluate(() => localStorage.getItem('vtp-sync-token'))
  await expect.poll(() => other.evaluate(() => localStorage.getItem('vtp-sync-token'))).not.toBe(token)
  await other.waitForTimeout(2000)
  await expect.poll(() => isSaved(other)).toBe(true)

  await page.getByPlaceholder(/Anotações secretas/).fill('Outra anotação')
  await page.getByRole('button', { name: 'Recarregar e escolher' }).click()
  await expect(page.getByRole('heading', { name: 'Qual campanha você quer abrir?' })).toBeVisible()
  await page.getByRole('button', { name: 'Abrir a do servidor' }).click()
  await expect(page.getByRole('toolbar', { name: 'Painéis da mesa' })).toBeVisible()
  expect(await countTokens(page)).toBe(2)
  await goToSection(page, 'Campanha')
  await expect(page.getByPlaceholder(/Anotações secretas/)).toHaveValue('Segredo do Mestre')
  await otherBrowser.close()
})

test('o NPC do gerador antigo sai da mesa e da campanha salva, e o herói fica', async ({ page, request }) => {
  await openSavedTable(page)
  await expect.poll(() => isSaved(page), { timeout: 15_000 }).toBe(true)
  const tableNames = async () => {
    const { backup } = await (await request.get('/api/campaign')).json()
    return JSON.parse(backup.storage.vtp_tableEntities ?? '[]').map(({ name }: { name: unknown }) => name)
  }
  const hero = { id: 'heroi', tableId: 'heroi', type: 'character', name: 'Herói da mesa' }
  const intruder = { id: 'velho', tableId: 'velho', type: 'creature', name: 'Corvus', notes: 'Gerado automaticamente pelo Arquétipo: Tecnomago Renegado' }

  await page.evaluate(beings => localStorage.setItem('vtp_tableEntities', JSON.stringify(beings)), [hero, intruder])
  await page.reload()
  await expect(page.getByRole('toolbar', { name: 'Painéis da mesa' })).toBeVisible()
  await expect.poll(() => countTokens(page)).toBe(1)
  await expect.poll(tableNames, { timeout: 15_000 }).toEqual(['Herói da mesa'])
})
