import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { expect, test, type Page } from '@playwright/test'
import { addToTable, countTokens, goToSection, openMasterTable } from './table.ts'

async function exportCampaign(page: Page) {
  await goToSection(page, 'Campanha')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar campanha' }).click()
  const path = await (await waiting).path()
  const content = JSON.parse(await readFile(path, 'utf8'))
  return { path, tables: content.tables, storage: content.storage }
}

function changedParts(before: Record<string, unknown>, after: Record<string, unknown>) {
  const names = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...names].filter(name => !isDeepStrictEqual(before[name], after[name]))
}

test('a campanha exportada volta inteira em outro navegador', async ({ page, browser }) => {
  const notes = 'O traidor é o Aladin. Não contar para ninguém.'
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Mapa')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')[0]?.mapX)).toBeDefined()
  await goToSection(page, 'Campanha')
  await page.getByPlaceholder(/Anotações secretas/).fill(notes)
  await page.evaluate(() => {
    localStorage.setItem('vtt_campaign_journal', '[{"id":"diario"}]')
    localStorage.setItem('vtt_campaign_timeline', '[{"id":"linha"}]')
  })
  const original = await exportCampaign(page)
  expect(original.tables.characters.length).toBeGreaterThan(0)
  expect(original.tables.maps.length).toBeGreaterThan(0)

  const other = await browser.newContext()
  const restored = await other.newPage()
  await openMasterTable(restored)
  await expect.poll(() => countTokens(restored)).toBe(0)
  await goToSection(restored, 'Campanha')
  restored.on('dialog', dialog => dialog.accept())

  const choosing = restored.waitForEvent('filechooser')
  await restored.getByRole('button', { name: 'Importar', exact: true }).click()
  const safetyCopy = restored.waitForEvent('download')
  const reloaded = restored.waitForEvent('load')
  await (await choosing).setFiles({
    name: 'campanha.coalizao',
    mimeType: 'application/json',
    buffer: await readFile(original.path),
  })
  expect((await safetyCopy).suggestedFilename()).toContain('antes-de-restaurar')
  await reloaded
  await openMasterTable(restored)

  await expect.poll(() => countTokens(restored)).toBe(1)
  const copy = await exportCampaign(restored)
  expect(changedParts(original.tables, copy.tables)).toEqual([])
  expect(changedParts(original.storage, copy.storage)).toEqual([])
  await expect(restored.getByPlaceholder(/Anotações secretas/)).toHaveValue(notes)
  await other.close()
})

test('um backup antigo soma à campanha sem apagar a mesa', async ({ page }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await expect.poll(() => countTokens(page)).toBe(1)
  await goToSection(page, 'Campanha')
  page.on('dialog', dialog => dialog.accept())

  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Importar', exact: true }).click()
  const reloaded = page.waitForEvent('load')
  const old = {
    app: 'VTT Coalizao',
    version: '1.0.0',
    data: { maps: [], characters: [{ id: 'heroi_antigo', name: 'Herói Antigo', campaignId: 'coalizao' }], quests: [{ id: 'q1', title: 'Resgate' }], domains: [{ id: 'field', name: 'Campo', type: 'Ecossistema', description: 'Aqui pastam os carneiros', isCustom: 1 }] },
  }
  await (await choosing).setFiles({
    name: 'antigo.coalizao',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  })
  await reloaded
  await openMasterTable(page)

  await expect.poll(() => countTokens(page)).toBe(1)
  await goToSection(page, 'Personagens')
  await expect(page.getByText('Herói Antigo').first()).toBeVisible()
  await expect(page.getByText('Aurelio Calopsittus').first()).toBeVisible()

  await page.evaluate(() => localStorage.setItem('vtp-seed-version', 'antiga'))
  await page.reload()
  await openMasterTable(page)
  await goToSection(page, 'Domínios')
  await expect(page.getByText('Aqui pastam os carneiros').first()).toBeVisible()
  await expect(page.getByText('Deserto', { exact: true }).first()).toBeVisible()
})
