import { expect, test } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

test('só quem tem a habilidade certa conserta um item', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ethan')
  await expect.poll(() => countTokens(page)).toBe(1)

  const openDurability = async () => {
    await goToSection(page, 'Mapa')
    const readSpot = () => page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])
    await expect.poll(async () => (await readSpot()).mapX).toBeGreaterThan(0)
    const { mapX, mapY } = await readSpot()
    await page.getByTestId('map-surface').dblclick({ position: { x: mapX, y: mapY } })
    await page.getByText('Durabilidade', { exact: true }).click()
  }
  await openDurability()
  await page.getByRole('button', { name: /^Desgastar/ }).first().click()
  await expect(page.getByText('Ninguém na mesa pode consertar. Precisa de Manutenção ou Forja.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Consertar/ }).first()).toBeDisabled()

  await addToTable(page, 'NPCs', 'Stam Abennor')
  await expect.poll(() => countTokens(page)).toBe(2)
  await openDurability()
  await expect(page.getByLabel('Quem conserta')).toHaveText(/Stam Abennor, Forja/)
  await page.getByLabel('Ouris', { exact: true }).fill('0')
  await expect(page.getByRole('button', { name: /^Consertar/, disabled: false })).toHaveCount(0)
  await page.getByLabel('Ouris', { exact: true }).fill('100')
  const repair = page.getByRole('button', { name: /^Consertar/, disabled: false }).first()
  await repair.click()
  const dp = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0].equipment))
  expect(dp).toContain('"dp":')
  const money = await page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0].money)
  expect(money).toBeLessThan(100)
  expect(errors).toEqual([])
})
