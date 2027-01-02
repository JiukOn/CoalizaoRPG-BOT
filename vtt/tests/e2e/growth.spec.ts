import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, goToSection, joinAsPlayer, openMasterTable } from './table.ts'

const readHero = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])

test('o herói fala a frase, chega ao nível 5 e evolui de classe', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await expect.poll(() => countTokens(page)).toBe(1)
  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await joinAsPlayer(player, sessionCode, 'Aurelio Calopsittus')

  await goToSection(page, 'Mapa')
  await page.getByRole('button', { name: 'Iniciativa' }).click()
  await page.getByRole('button', { name: 'Rolar Iniciativa' }).click()
  await player.getByRole('button', { name: 'Mais', exact: true }).click()
  await player.getByRole('button', { name: /^Falar a frase/ }).click()
  await expect.poll(async () => (await readHero(page)).effects?.map((effect: { id: string }) => effect.id)).toEqual(['catchphrase'])

  await page.getByRole('button', { name: 'Dar XP' }).click()
  await page.getByLabel('XP para cada jogador').fill('500')
  await page.getByRole('button', { name: 'Distribuir XP' }).click()
  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Ficha' }).click()
  await player.getByRole('button', { name: 'Subir de nível' }).click()
  const levelUp = player.getByRole('dialog', { name: 'Subir para o nível 5' }).getByRole('button', { name: 'Subir de nível' })
  while (!await levelUp.isEnabled()) await player.getByRole('button', { name: 'Somar 1 em Vitalidade' }).click()
  await levelUp.click()
  await expect.poll(async () => (await readHero(page)).level).toBe(5)

  await goToSection(page, 'Personagens')
  await page.getByRole('main').getByText('Aurelio Calopsittus', { exact: true }).locator('visible=true').first().click()
  await page.getByRole('button', { name: 'Evoluir classe' }).click()
  await page.getByRole('radio', { name: /Altruísta/ }).check()
  await page.getByRole('button', { name: 'Evoluir', exact: true }).click()
  await expect.poll(async () => (await readHero(page)).classId).toBe('altruist')
  const { abilities, multipliers } = await readHero(page)
  expect(abilities.legacy).toBe('invincible_courage')
  expect(Object.values(abilities.active)).toContain('vitality_shield')
  expect(multipliers.crm).toBe(2)
  await expect(page.getByRole('button', { name: 'Evoluir classe' })).toHaveCount(0)

  await phone.close()
  expect(errors).toEqual([])
})
