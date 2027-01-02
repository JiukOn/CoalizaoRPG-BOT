import { expect, test } from '@playwright/test'
import { addToTable, countTokens, joinAsPlayer, openMasterTable } from './table.ts'

test('o Mestre abre a mesa, o jogador entra e ataca', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))

  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await addToTable(page, 'NPCs', 'Aladin')
  await expect.poll(() => countTokens(page)).toBe(2)

  const status = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  player.on('pageerror', error => errors.push(error.message))
  await joinAsPlayer(player, status.sessionCode, 'Aurelio Calopsittus')
  await expect(player.getByRole('navigation', { name: 'Áreas do jogador' })).toBeVisible()

  await player.getByRole('button', { name: 'Mais', exact: true }).click()
  await player.getByRole('button', { name: /Ataque completo/ }).click()
  await player.getByRole('combobox').selectOption({ label: 'Aladin' })
  await player.getByRole('button', { name: 'Atacar', exact: true }).click()
  await expect(player.getByText(/^(Acertou e causou|Errou$)/)).toBeVisible()

  await phone.close()
  expect(errors).toEqual([])
})
