import { expect, test } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

test('a névoa chega em pedaços e esconde quem está sob ela', async ({ page, browser, request }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await addToTable(page, 'NPCs', 'Aladin')
  await expect.poll(() => countTokens(page)).toBe(2)
  await goToSection(page, 'Mapa')
  const status = await (await request.get('/api/status')).json()

  const phone = await browser.newContext()
  const player = await phone.newPage()
  const frames: string[] = []
  player.on('websocket', socket => socket.on('framereceived', ({ payload }) => frames.push(String(payload))))
  await player.goto('/#/player')
  await player.getByLabel('Código da campanha').fill(status.sessionCode)
  await player.getByRole('button', { name: 'Encontrar a mesa' }).click()
  await player.getByRole('button', { name: /Aurelio Calopsittus/ }).click()
  await player.getByRole('button', { name: 'Entrar na mesa' }).click()
  await expect(player.getByRole('navigation', { name: 'Áreas do jogador' })).toBeVisible()
  const lastState = () => frames.findLast(frame => frame.includes('"entityMap"')) ?? ''
  expect(lastState()).toContain('Aladin')

  await page.getByRole('button', { name: 'Agora não' }).click()
  await page.getByRole('button', { name: 'Névoa', exact: true }).click()
  await page.getByRole('button', { name: 'Névoa desligada' }).click()
  await expect.poll(lastState).not.toContain('Aladin')
  expect(lastState()).toContain('Aurelio')

  frames.length = 0
  await page.getByRole('button', { name: 'Pincel de revelar' }).click()
  await page.mouse.move(500, 300)
  await page.mouse.down()
  await page.mouse.move(900, 600, { steps: 60 })
  await page.mouse.up()
  const patches = () => frames.filter(frame => frame.includes('"map_patch"'))
  await expect.poll(() => patches().length).toBeGreaterThan(5)
  expect(frames.some(frame => frame.includes('"map_update"'))).toBe(false)
  const bytes = patches().join('').length
  expect(bytes).toBeLessThan(60_000)
  await phone.close()
})
