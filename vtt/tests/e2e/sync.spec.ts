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
