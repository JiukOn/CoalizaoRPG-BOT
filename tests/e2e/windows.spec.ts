import { expect, test } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

test('Esc fecha as janelas e o resumo só mostra o que aconteceu', async ({ page }) => {
  await openMasterTable(page)
  for (const name of ['Documentos e pistas', 'Resumo da sessão']) {
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    const tool = page.getByRole('button', { name })
    if (!await tool.isVisible()) await page.getByText('Narrativa', { exact: true }).click()
    await tool.click()
    const dialog = page.getByRole('dialog', { name })
    await expect(dialog).toBeVisible()
    if (name === 'Resumo da sessão') await expect(dialog).toContainText('Nada aconteceu na mesa hoje')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})

test('painéis da mesa não ficam um em cima do outro', async ({ page }) => {
  await openMasterTable(page)
  const dock = page.getByRole('toolbar', { name: 'Painéis da mesa' })
  for (const name of ['Iniciativa', 'Combate', 'Dados', 'Conversa']) await dock.getByRole('button', { name }).click()
  const boxes = await page.locator('.panel:not(.panel-hidden)').evaluateAll(panels => panels.map(panel => {
    const { left, right } = panel.getBoundingClientRect()
    return { left, right }
  }))
  expect(boxes).toHaveLength(2)
  const [first, second] = boxes.sort((a, b) => a.left - b.left)
  expect(first?.right).toBeLessThanOrEqual(second?.left ?? 0)
})

test('o mesmo herói não entra duas vezes na mesa', async ({ page }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Ethan')
  await expect.poll(() => countTokens(page)).toBe(1)
  await addToTable(page, 'Personagens', 'Ethan')
  await expect(page.getByRole('heading', { name: 'Mapa' })).toBeVisible()
  await goToSection(page, 'Mapa')
  expect(await countTokens(page)).toBe(1)
})
