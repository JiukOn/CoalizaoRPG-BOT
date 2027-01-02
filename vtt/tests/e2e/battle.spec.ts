import { expect, test } from '@playwright/test'
import { addToTable, countTokens, goToSection, joinAsPlayer, openMasterTable } from './table.ts'

test('o Mestre conduz o combate, e a ordem continua depois de recarregar', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await addToTable(page, 'NPCs', 'Aladin')
  await expect.poll(() => countTokens(page)).toBe(2)
  await goToSection(page, 'Mapa')

  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  await joinAsPlayer(player, sessionCode, 'Aurelio Calopsittus')

  const dock = page.getByRole('toolbar', { name: 'Painéis da mesa' })
  const initiative = page.getByRole('region', { name: 'Iniciativa' })
  await dock.getByRole('button', { name: /Iniciativa/ }).click()
  await initiative.getByRole('button', { name: 'Rolar Iniciativa' }).click()
  await expect(player.getByRole('group', { name: 'Rodada 1' })).toBeVisible()
  await initiative.getByRole('button', { name: 'Próximo' }).click()
  await initiative.getByRole('button', { name: 'Próximo' }).click()
  await expect(player.getByRole('group', { name: 'Rodada 2' })).toBeVisible()

  await page.reload()
  await expect(initiative.getByText('Rodada 2')).toBeVisible()

  await goToSection(page, 'NPCs')
  await page.locator('.app-body').getByText('Aladin', { exact: true }).first().click({ button: 'right' })
  await page.getByText('Adicionar à Mesa').click()
  await goToSection(page, 'Mapa')
  await initiative.getByRole('button', { name: 'Incluir na ordem' }).click()
  await expect(initiative.getByRole('listitem')).toHaveCount(3)

  await dock.getByRole('button', { name: 'Combate' }).click()
  await initiative.getByRole('button', { name: 'Espólio' }).click()
  const loot = page.getByRole('dialog', { name: 'Espólio' })
  await loot.getByLabel('Quem recebe').selectOption({ label: 'Aurelio Calopsittus' })
  await loot.getByRole('button', { name: 'Entregar' }).click()
  const readMoney = () => page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0].money ?? 0)
  await expect.poll(readMoney).toBeGreaterThan(0)

  const combat = page.getByRole('region', { name: 'Combate' })
  await combat.getByLabel('Quem ataca').selectOption({ label: 'Aurelio Calopsittus' })
  await combat.getByLabel('Quem defende').selectOption({ index: 2 })
  await combat.getByRole('button', { name: 'Resolver ataque' }).click()
  await expect(combat.getByRole('status')).toBeVisible()

  await dock.getByRole('button', { name: 'Atalhos' }).click()
  await page.getByRole('region', { name: 'Atalhos' }).getByRole('button', { name: '1 Ataque FRC' }).click()
  await expect(page.getByRole('region', { name: 'Conversa' }).getByText(/Mestre rolou 1d20/)).toBeVisible()

  await phone.close()
  expect(errors).toEqual([])
})
