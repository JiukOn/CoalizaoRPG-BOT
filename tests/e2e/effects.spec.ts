import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

function readHero(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])
}

async function applyEffect(page: Page, category: string, name: string) {
  await page.getByRole('button', { name: category, exact: true }).click()
  await page.locator('.modal').getByText(name, { exact: true }).locator('xpath=../..').getByRole('button', { name: 'Aplicar' }).click()
}

test('os efeitos agem no turno, o jogador fica furtivo e o item se desgasta', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ethan')
  await expect.poll(() => countTokens(page)).toBe(1)
  const { hp } = await readHero(page)

  const openConditions = async () => {
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await page.getByText('Tática', { exact: true }).click()
    await page.getByRole('button', { name: 'Condições' }).click()
  }
  await openConditions()
  await applyEffect(page, 'Condições', 'Sangramento')
  await page.locator('.modal .card-header button').click()

  await goToSection(page, 'Mapa')
  await page.getByRole('toolbar', { name: 'Painéis da mesa' }).getByRole('button', { name: /Iniciativa/ }).click()
  await page.getByRole('button', { name: 'Rolar Iniciativa' }).click()
  await expect.poll(async () => (await readHero(page)).hp).toBe(hp - 1)

  const status = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(status.sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: /Ethan/ }).click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()

  await player.evaluate(() => { Math.random = () => 0.7 })
  await player.getByRole('button', { name: 'Mais', exact: true }).click()
  await player.getByRole('button', { name: /Ambiental/ }).click()
  await expect.poll(async () => (await readHero(page)).stealth?.level).toBe('hidden')
  await expect(player.getByRole('heading', { name: /^Oculto/ })).toBeVisible()

  await player.evaluate(() => { Math.random = () => 0 })
  await player.getByRole('button', { name: 'Corpo a corpo' }).click()
  await expect.poll(async () => {
    const { equipment } = await readHero(page)
    return Object.values(equipment as Record<string, { dp?: number, dpMax?: number }>).some(item => item?.dp === Number(item?.dpMax) - 1)
  }).toBe(true)

  await openConditions()
  await applyEffect(page, 'Condições', 'Travado')
  await page.locator('.modal .card-header button').click()
  await expect(player.getByText('Você não pode agir agora.')).toBeVisible()

  await phone.close()
  expect(errors).toEqual([])
})
