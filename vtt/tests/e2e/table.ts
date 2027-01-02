import { expect, type Page } from '@playwright/test'
import { joinAsBot } from './fakeBot.ts'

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

export async function signIn(player: Page, sessionCode: string, username: string, password: string) {
  await player.goto(`/player.html?code=${sessionCode}`)
  await player.getByLabel('Usuário').fill(username)
  await player.getByLabel('Senha').fill(password)
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()
}

export async function joinAsPlayer(player: Page, sessionCode: string, hero: string) {
  const bot = await joinAsBot()
  await signIn(player, sessionCode, hero, 'lua#2027')
  const { pedido } = await bot.next('bot_login')
  bot.send({ type: 'bot_login_feito', pedido, situacao: 'certo', personagem: hero })
  await expect(player.getByRole('navigation', { name: 'Áreas do jogador' })).toBeVisible()
  bot.ws.close()
}

export async function openTool(page: Page, group: string, name: string) {
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  const tool = page.getByRole('button', { name })
  if (!await tool.isVisible()) await page.getByText(group, { exact: true }).click()
  await tool.click()
}
