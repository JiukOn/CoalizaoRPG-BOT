import { expect, test } from '@playwright/test'
import { countTokens, goToSection, openMasterTable } from './table.ts'

test('o Mestre gera um NPC, uma criatura e uma masmorra', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByText('Tática', { exact: true }).click()
  await page.getByRole('button', { name: 'Gerar NPC' }).click()
  await page.getByLabel('Nível').selectOption('5')
  await page.getByLabel('Nome').fill('Guarda da ponte')
  await page.getByRole('button', { name: 'Colocar na mesa' }).click()
  await expect.poll(() => countTokens(page)).toBe(1)

  await goToSection(page, 'Bestiário')
  await page.getByRole('button', { name: 'Forja de Criaturas' }).click()
  await page.getByLabel(/^Nível/).selectOption('8')
  await page.getByLabel('Nome').fill('Fera da ponte')
  await page.getByRole('button', { name: 'Salvar no bestiário' }).click()
  await expect(page.getByText('Fera da ponte', { exact: true })).toBeVisible()

  await goToSection(page, 'Mapa')
  await page.getByRole('button', { name: 'Gerar masmorra' }).first().click()
  await page.locator('.modal').getByRole('button', { name: 'Gerar masmorra' }).click()
  await expect(page.getByTitle(/Entrada da masmorra/)).toBeInViewport()
  await expect(page.getByTitle(/Criatura sugerida/)).not.toHaveCount(0)
  expect(errors).toEqual([])
})
