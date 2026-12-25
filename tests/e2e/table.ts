import { expect, type Page } from '@playwright/test'

export async function openMasterTable(page: Page) {
  await page.route('**/api/campaign/**', route => route.fulfill({ status: 404, json: {} }))
  await openSavedTable(page)
}

export async function openSavedTable(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('toolbar', { name: 'Painéis da mesa' })).toBeVisible()
}

export async function goToSection(page: Page, name: string) {
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByRole('button', { name, exact: true }).first().click()
}

export async function addToTable(page: Page, section: string, name: string) {
  await goToSection(page, section)
  await page.getByText(name, { exact: true }).first().click({ button: 'right' })
  await page.getByText('Adicionar à Mesa').click()
}

export function countTokens(page: Page): Promise<number> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]').length)
}
