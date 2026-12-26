import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

function readEffects(page: Page) {
  return page.evaluate(() => (JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]') as { effects?: { id: string }[] }[])
    .map(entity => (entity.effects ?? []).map(effect => effect.id)))
}

async function openTactics(page: Page, name: string) {
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByText('Tática', { exact: true }).click()
  await page.getByRole('button', { name }).click()
}

test('a aura alcança quem está perto e o grupo viaja junto', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ethan')
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await expect.poll(() => countTokens(page)).toBe(2)
  await goToSection(page, 'Mapa')

  await openTactics(page, 'Auras')
  await page.locator('.modal select').first().selectOption({ label: 'Ethan' })
  await page.locator('.modal select').nth(1).selectOption({ label: 'Harmonia' })
  await expect(page.locator('.modal').getByRole('checkbox')).toBeChecked()
  await page.getByRole('button', { name: 'Ativar por 1d4 de XP' }).click()
  await expect.poll(() => readEffects(page)).toEqual([['aura_harmony'], ['under_harmony']])

  await openTactics(page, 'Movimento do grupo')
  await page.getByRole('button', { name: 'Viajar no dia' }).click()
  await expect(page.locator('.modal').getByRole('status')).toHaveText(/até \d+ km no dia/)
  await page.locator('.modal .card-header button').click()

  const [{ mapX, mapY }] = await page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]'))
  await page.getByRole('button', { name: 'Área de efeito' }).click()
  await page.getByTestId('map-surface').click({ position: { x: mapX + 60, y: mapY + 60 } })
  await page.getByRole('button', { name: /Resolver efeito da área/ }).click()
  const modal = page.locator('.modal')
  await modal.getByRole('button', { name: 'Efeito', exact: true }).click()
  await modal.getByRole('combobox').selectOption({ label: 'Lentidão' })
  await modal.getByRole('button', { name: /^Aplicar em [12]$/ }).click()
  await expect.poll(async () => (await readEffects(page))[0]).toContain('slowness')
  expect(errors).toEqual([])
})
