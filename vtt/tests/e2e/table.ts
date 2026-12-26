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

export async function joinAsPlayer(player: Page, sessionCode: string, hero: string | RegExp) {
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: hero }).first().click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()
  await expect(player.getByRole('navigation', { name: 'Áreas do jogador' })).toBeVisible()
}

export async function openTool(page: Page, group: string, name: string) {
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  const tool = page.getByRole('button', { name })
  if (!await tool.isVisible()) await page.getByText(group, { exact: true }).click()
  await tool.click()
}
