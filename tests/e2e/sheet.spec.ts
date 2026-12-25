import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, openMasterTable } from './table.ts'

function readHero(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])
}

test('o jogador descansa, troca a arma e gasta um ponto, e o Mestre ativa uma aura', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await expect.poll(() => countTokens(page)).toBe(1)
  expect((await readHero(page)).weaponDamage).toBeTruthy()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByText('Tática', { exact: true }).click()
  await page.getByRole('button', { name: 'Auras' }).click()
  await expect(page.getByText('Alcance de 9 m por 2 turnos')).toBeVisible()
  await page.getByRole('button', { name: 'Ativar por 1d4 de XP' }).click()
  await expect.poll(async () => (await readHero(page)).effects?.map((effect: { id: string }) => effect.id)).toEqual(['aura_harmony'])

  await page.getByText('Aurelio Calopsittus', { exact: true }).first().click()
  await page.getByTitle('Ponto de Criatividade').click()
  await expect.poll(async () => (await readHero(page)).creativityPoint).toBe(true)
  await page.locator('.modal .card-header button').click()
  await page.getByLabel('Ponto de Estilo').check()
  await expect.poll(async () => (await readHero(page)).stylePoint).toBe(true)

  const status = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(status.sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: /Aurelio Calopsittus/ }).click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()

  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Ficha' }).click()
  await player.getByRole('button', { name: 'Usar Ponto de Estilo' }).click()
  await expect.poll(async () => (await readHero(page)).stylePoint).toBe(false)

  await player.getByTitle('Descansar').click()
  await player.getByRole('button', { name: 'Rolar descanso' }).click()
  await expect(player.getByText(/^\d+, (Desastre|Ruim|Normal|Bom|Crítico)$/)).toBeVisible()
  await player.getByRole('button', { name: 'Fechar' }).last().click()

  await player.getByRole('button', { name: 'Itens' }).first().click()
  await expect(player.getByText('Porrete', { exact: true })).toBeVisible()
  await player.getByRole('button', { name: 'Desequipar Porrete' }).click()
  await expect.poll(async () => (await readHero(page)).weaponDamage).toBe('')

  await phone.close()
  expect(errors).toEqual([])
})
