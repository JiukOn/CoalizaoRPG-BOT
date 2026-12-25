import { expect, test } from '@playwright/test'
import { countTokens, goToSection, openMasterTable } from './table.ts'

test('o Mestre abre e fecha a ficha de uma criatura e a coloca na mesa', async ({ page }) => {
  await openMasterTable(page)
  await goToSection(page, 'Bestiário')
  await page.getByRole('searchbox').fill('Lobo')
  await page.getByRole('button', { name: /Lobo Infernal/ }).click()
  const detail = page.getByRole('article', { name: 'Lobo Infernal' })
  await detail.getByRole('button', { name: 'Colocar na mesa' }).click()
  await expect.poll(() => countTokens(page)).toBe(1)
  await detail.getByRole('button', { name: 'Fechar detalhes' }).click()
  await expect(detail).toBeHidden()
})

test('o Mestre escreve, corrige e apaga uma sessão', async ({ page }) => {
  await openMasterTable(page)
  await goToSection(page, 'Campanha')
  await page.getByRole('button', { name: 'Nova sessão' }).click()
  await page.getByLabel('Título').fill('A ponte caiu')
  await page.getByRole('button', { name: 'Salvar sessão' }).click()
  await page.getByRole('button', { name: /A ponte caiu/ }).click()
  await page.getByRole('button', { name: 'Editar' }).click()
  await page.getByLabel('O que aconteceu').fill('Todos sobreviveram, menos a ponte.')
  await page.getByRole('button', { name: 'Salvar sessão' }).click()
  await expect(page.getByText('Todos sobreviveram, menos a ponte.')).toBeVisible()
  page.on('dialog', dialog => dialog.accept())
  await page.getByRole('article').getByRole('button', { name: 'Excluir' }).click()
  await expect(page.getByRole('button', { name: /A ponte caiu/ })).toHaveCount(0)
})

test('as métricas contam os dados rolados na mesa', async ({ page }) => {
  await openMasterTable(page)
  await goToSection(page, 'Métricas')
  await expect(page.getByText('Ainda não há nada para contar')).toBeVisible()
  await goToSection(page, 'Mapa')
  await page.locator('.die-button').click()
  await goToSection(page, 'Métricas')
  await expect(page.getByText('Média de 1 rolagem.')).toBeVisible()
})
