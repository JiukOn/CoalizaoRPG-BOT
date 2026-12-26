import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, joinAsPlayer, openMasterTable } from './table.ts'

function readHero(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])
}

test('o jogador descansa, troca a arma, vende e gasta um ponto, e o Mestre ativa uma aura', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ling Tạw Nìm')
  await expect.poll(() => countTokens(page)).toBe(1)
  expect((await readHero(page)).weaponDamage).toBeTruthy()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByText('Tática', { exact: true }).click()
  await page.getByRole('button', { name: 'Auras' }).click()
  await expect(page.getByText('Alcance de 10 m por 2 turnos')).toBeVisible()
  await page.getByRole('button', { name: 'Ativar por 1d4 de XP' }).click()
  await expect.poll(async () => (await readHero(page)).effects?.map((effect: { id: string }) => effect.id)).toEqual(['aura_chaos'])

  await page.getByText('Ling Tạw Nìm', { exact: true }).first().click()
  await page.getByLabel('Ponto de Criatividade').click()
  await expect.poll(async () => (await readHero(page)).creativityPoint).toBe(true)
  await page.getByLabel('Ponto de Estilo').click()
  await expect.poll(async () => (await readHero(page)).stylePoint).toBe(true)

  const status = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(status.sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: /Ling Tạw Nìm/ }).click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()

  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Ficha' }).click()
  await player.getByRole('button', { name: 'Usar Ponto de Estilo' }).click()
  await expect.poll(async () => (await readHero(page)).stylePoint).toBe(false)

  await player.getByRole('button', { name: 'Descansar' }).click()
  await player.getByRole('button', { name: 'Rolar descanso' }).click()
  await expect(player.getByText(/^\d+, (Desastre|Ruim|Normal|Bom|Crítico)$/)).toBeVisible()
  await player.getByRole('button', { name: 'Fechar' }).last().click()

  await player.getByRole('button', { name: 'Itens' }).first().click()
  const before = await readHero(page)
  await player.getByRole('button', { name: 'Desequipar Peitoral de Ossos' }).click()
  await expect.poll(async () => (await readHero(page)).tempModifiers.frc).toBe(before.tempModifiers.frc - 2)
  await player.getByRole('button', { name: 'Desequipar Bastão de Madeira' }).click()
  await expect.poll(async () => (await readHero(page)).weaponDamage).toBe('')
  const bag = (await readHero(page)).inventory.map((item: { name: string }) => item.name)
  expect(bag).toEqual(expect.arrayContaining(['Peitoral de Ossos', 'Bastão de Madeira']))

  await player.getByRole('button', { name: 'Mercador' }).click()
  const purse = async () => Number((await readHero(page)).money ?? 0)
  const money = await purse()
  await player.getByRole('button', { name: /^Vender/ }).click()
  await player.getByRole('button', { name: /^\+\d+ ₾$/ }).first().click()
  await expect.poll(purse).toBeGreaterThan(money)
  await player.keyboard.press('Escape')
  await expect(player.getByRole('button', { name: 'Fechar Loja' })).toHaveCount(0)

  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Mapa' }).click()
  await player.getByRole('button', { name: 'Vida e energia' }).click()
  const { hp } = await readHero(page)
  await player.getByRole('button', { name: 'Tirar 1 de Vida' }).click()
  await expect.poll(async () => (await readHero(page)).hp).toBe(Math.max(0, hp - 1))

  await phone.close()
  expect(errors).toEqual([])
})

test('as anotações voltam quando o jogador recarrega a página', async ({ page, browser, request }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext()
  const player = await phone.newPage()
  const openNotes = async () => {
    await joinAsPlayer(player, sessionCode, /Aurelio Calopsittus/)
    await player.getByRole('button', { name: 'Ficha', exact: true }).first().click()
    await player.getByRole('button', { name: 'Notas' }).click()
    return player.getByLabel('Anotações')
  }
  await (await openNotes()).fill('O prefeito mentiu.')
  await expect(player.getByText('Guardando...')).toHaveCount(0)
  await player.reload()
  await expect(await openNotes()).toHaveValue('O prefeito mentiu.')
  await phone.close()
})
