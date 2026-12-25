import { expect, test } from '@playwright/test'
import { addToTable, joinAsPlayer, openMasterTable, openTool } from './table.ts'

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

test('o que o Mestre revela chega ao jogador', async ({ page, browser, request }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vtt_campaign_quests', JSON.stringify([{ id: 'q1', title: 'Resgatar o ferreiro', status: 'active', objectives: [] }]))
  })
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ethan')
  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const player = await phone.newPage()
  await joinAsPlayer(player, sessionCode, /Ethan/)

  await openTool(page, 'Narrativa', 'Documentos e pistas')
  const documents = page.getByRole('dialog', { name: 'Documentos e pistas' })
  await documents.getByRole('button', { name: 'Novo' }).click()
  await documents.getByRole('button', { name: 'Revelar aos Jogadores' }).click()
  const letter = player.getByRole('dialog', { name: 'Novo Documento' })
  await expect(letter).toBeVisible()
  await player.keyboard.press('Escape')
  await expect(letter).toBeHidden()
  await page.keyboard.press('Escape')

  await openTool(page, 'Narrativa', 'Cenas ilustradas')
  const scenes = page.getByRole('dialog', { name: 'Cenas' })
  await scenes.getByRole('button', { name: /Novo Cenário/ }).click()
  await scenes.getByPlaceholder(/Título/).fill('Taverna')
  await scenes.locator('input[type=file]').setInputFiles({ name: 'cena.png', mimeType: 'image/png', buffer: PIXEL })
  await scenes.getByRole('button', { name: /Salvar|Criar/ }).click()
  await scenes.getByRole('button', { name: /Apresentar/ }).click()
  await expect(player.getByRole('dialog', { name: 'Taverna' })).toBeVisible()
  await player.keyboard.press('Escape')

  await openTool(page, 'Narrativa', 'Fala de NPC')
  await page.getByPlaceholder(/palavras/).fill('Bem-vindos à vila.')
  await page.getByRole('button', { name: 'Projetar Fala' }).click()
  await expect(player.getByText('Bem-vindos à vila.').filter({ visible: true }).first()).toBeVisible()
  await player.getByRole('button', { name: 'Fechar fala' }).click()

  await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Ficha' }).click()
  await player.getByRole('button', { name: /Missões/ }).click()
  await expect(player.getByText('Resgatar o ferreiro').filter({ visible: true }).first()).toBeVisible()
  await phone.close()
})
