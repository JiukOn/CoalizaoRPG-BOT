import { expect, test } from '@playwright/test'
import { addToTable, goToSection, joinAsPlayer, openMasterTable, openTool } from './table.ts'

test('o Mestre recarrega a página e ainda vê quem está na mesa', async ({ page, browser }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await page.getByRole('button', { name: 'Convidar jogadores' }).click()
  const invitation = page.getByRole('dialog', { name: 'Convidar jogadores' })
  await expect(invitation.getByRole('img', { name: 'QR code para entrar na mesa' })).toBeVisible()
  const code = await invitation.getByText(/^[A-Z0-9]{6}$/).innerText()
  await page.keyboard.press('Escape')

  const context = await browser.newContext({ serviceWorkers: 'block' })
  const player = await context.newPage()
  await joinAsPlayer(player, code, 'Aurelio Calopsittus')

  await page.reload()
  await goToSection(page, 'Servidor')
  await expect(page.getByRole('heading', { name: 'Quem está na mesa' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Aurelio' })).toBeVisible()
  await expect(page.getByText(code, { exact: true })).toBeVisible()

  await openTool(page, 'Narrativa', 'Fala de NPC')
  const speech = page.getByRole('dialog', { name: 'Fala de NPC' })
  await speech.getByLabel('Quem fala').selectOption({ label: 'Aladin' })
  await speech.getByLabel('O que diz').fill('A ponte caiu, e o rio leva quem insiste.')
  await speech.getByRole('button', { name: 'Mostrar a fala' }).click()
  for (const screen of [page, player]) {
    const line = screen.getByRole('status', { name: 'Fala de Aladin' })
    await expect(line).toContainText('A ponte caiu')
    await line.getByRole('button', { name: 'Fechar fala' }).click()
    await expect(line).toBeHidden()
  }
  await context.close()
})

test('o Mestre abre a mesa para a internet e o convite passa a levar o link novo', async ({ page }) => {
  const address = 'https://mesa-de-teste.trycloudflare.com'
  await page.routeWebSocket(/localhost:3001/, socket => {
    const server = socket.connectToServer()
    socket.onMessage(message => {
      const { type } = JSON.parse(String(message))
      if (!type.startsWith('internet_')) return server.send(message)
      const internet = type === 'internet_open' ? { state: 'open', address } : { state: 'closed' }
      return socket.send(JSON.stringify({ type: 'internet_status', internet }))
    })
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.title = text } } })
  })
  await openMasterTable(page)
  await page.getByRole('button', { name: 'Convidar jogadores' }).click()
  const invitation = page.getByRole('dialog', { name: 'Convidar jogadores' })
  const code = await invitation.getByText(/^[A-Z0-9]{6}$/).innerText()
  await invitation.getByRole('button', { name: 'Abrir para a internet' }).click()
  await expect(invitation.getByText('de qualquer lugar')).toBeVisible()
  await invitation.getByRole('button', { name: 'Copiar link' }).click()
  await expect(page).toHaveTitle(`${address}/player.html?code=${code}`)
  await invitation.getByRole('button', { name: 'Fechar para a internet' }).click()
  await expect(invitation.getByText('no mesmo Wi-Fi')).toBeVisible()
})

test('o jogador é avisado da queda e volta sozinho para a mesa', async ({ page, browser }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await page.getByRole('button', { name: 'Convidar jogadores' }).click()
  const code = await page.getByRole('dialog', { name: 'Convidar jogadores' }).getByText(/^[A-Z0-9]{6}$/).innerText()

  const context = await browser.newContext({ serviceWorkers: 'block' })
  const player = await context.newPage()
  let isDown = false
  let drop = async () => {}
  await player.routeWebSocket(/localhost:3001/, async socket => {
    if (isDown) return socket.close()
    socket.connectToServer()
    drop = () => socket.close()
  })
  await joinAsPlayer(player, code, 'Aurelio Calopsittus')
  isDown = true
  await drop()
  const notice = player.getByText('A conexão com a mesa caiu')
  await expect(notice).toBeVisible()
  isDown = false
  await player.getByRole('button', { name: 'Tentar agora' }).click()
  await expect(notice).toBeHidden()
  await expect(player.getByRole('status', { name: 'Conectado' })).toBeVisible()
  await context.close()
})

test('o tema e a cor escolhidos continuam depois de recarregar', async ({ page }) => {
  await openMasterTable(page)
  await openTool(page, 'Sessão', 'Configurações')
  await page.getByRole('button', { name: 'Claro' }).click()
  await page.getByRole('button', { name: 'Verdete' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'cyan')
  await openTool(page, 'Sessão', 'Configurações')
  await expect(page.getByRole('button', { name: 'Verdete' })).toHaveAttribute('aria-pressed', 'true')
})
