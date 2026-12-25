import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, openMasterTable } from './table.ts'

function readHero(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0])
}

test('o jogador gasta uma flecha por ataque e investiga com a tendência, e o servidor rola os dados', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ravi')
  await expect.poll(() => countTokens(page)).toBe(1)

  const status = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(status.sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: /Ravi/ }).click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()

  const countArrows = async () => (await readHero(page)).inventory.find((item: { id: string }) => item.id === 'arrows').quantity
  const before = await countArrows()
  await player.getByRole('button', { name: 'À distância' }).click()
  await expect.poll(countArrows).toBe(before - 1)

  await player.getByRole('button', { name: 'Mais', exact: true }).click()
  const tendencies = player.getByRole('group', { name: 'Tendência do próximo teste' })
  await tendencies.getByRole('button').first().click()
  await player.getByRole('button', { name: /^Texto/ }).click()
  await expect(tendencies.getByRole('button', { pressed: true })).toHaveCount(0)
  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Conversa' }).click()
  await expect(player.getByText(/tendência .*Investigação, texto/).first()).toBeVisible()


  await player.evaluate(() => { Math.random = () => 0.999 })
  const rolls = 12
  for (let i = 0; i < rolls; i++) {
    await player.getByPlaceholder('Escreva ou role com /r 1d20').fill('/r 1d20 [Sorte]')
    await player.getByRole('button', { name: 'Enviar' }).click()
  }
  const luck = player.getByText('Sorte', { exact: true })
  await expect(luck).toHaveCount(rolls)
  expect(await player.getByText(/Crítico!/).count()).toBeLessThan(rolls)
  await player.getByPlaceholder('Escreva ou role com /r 1d20').fill('/oposto Ravi +2 vs Guarda +1')
  await player.getByRole('button', { name: 'Enviar' }).click()
  await expect(player.getByText(/contra Guarda: /).first()).toBeVisible()

  await phone.close()
  expect(errors).toEqual([])
})
