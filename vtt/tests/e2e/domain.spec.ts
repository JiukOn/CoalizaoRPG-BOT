import { expect, test } from '@playwright/test'
import { goToSection, openMasterTable } from './table.ts'

test('o líder entra em guerra e o domínio continua salvo', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await goToSection(page, 'Domínios')
  await page.getByRole('button', { name: 'Pontos de Comando' }).click()
  await page.getByLabel('Líder do domínio').selectOption({ index: 1 })
  await page.getByLabel('Total de soldados').fill('100')
  await page.getByLabel('Rações', { exact: true }).fill('50')
  await page.getByLabel(/^Combate direto/).fill('90')
  await expect(page.getByLabel(/^Combate direto/)).toHaveValue('60')
  await page.getByRole('button', { name: 'Iniciar guerra' }).click()
  await page.getByRole('button', { name: 'Passar um dia' }).click()
  await expect(page.getByText(/Faltou comida/)).toBeVisible()

  await page.reload()
  await goToSection(page, 'Domínios')
  await page.getByRole('button', { name: 'Pontos de Comando' }).click()
  await expect(page.getByLabel('Total de soldados')).toHaveValue('100')
  await expect(page.getByText('A guerra começou')).toBeVisible()
  await page.screenshot({ path: '/tmp/d.png', fullPage: true })
  expect(errors).toEqual([])
})
