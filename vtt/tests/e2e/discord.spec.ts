import { provar } from '@coalizao/compartilhado/ligacao.ts'
import { expect, test } from '@playwright/test'
import WebSocket from 'ws'
import { DISCORD_LINK } from './discordLink.ts'
import { addToTable, goToSection, openMasterTable } from './table.ts'

type Message = { type: string } & Record<string, string>

async function joinAsBot() {
  const ws = new WebSocket('ws://localhost:3001')
  const inbox: Message[] = []
  ws.on('message', data => inbox.push(JSON.parse(String(data))))
  await new Promise(resolve => ws.once('open', resolve))
  const send = (message: object) => ws.send(JSON.stringify(message))
  const next = async (type: string) => {
    await expect.poll(() => inbox.some(message => message.type === type)).toBe(true)
    return inbox.splice(inbox.findIndex(message => message.type === type), 1)[0]!
  }
  send({ type: 'bot_ola', mesa: DISCORD_LINK.mesa, desafio: 'nosso' })
  const { desafio } = await next('bot_desafio')
  send({ type: 'bot_prova', prova: provar(DISCORD_LINK.chave, 'bot', desafio!, 'nosso') })
  return { ws, send, next, seen: () => inbox.filter(({ type }) => type === 'bot_rolagem').map(({ texto }) => texto).join('\n') }
}

test('o link do Discord abre a mesa com o herói certo, e recarregar não derruba ninguém', async ({ page, browser }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  const bot = await joinAsBot()
  const { codigo } = await bot.next('bot_mesa')
  await goToSection(page, 'Servidor')
  await expect(page.getByText('O bot está na mesa')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('servidor.png') })

  bot.send({ type: 'bot_entrada', pedido: '1', personagem: 'aurélio calopsittus' })
  const { bilhete } = await bot.next('bot_bilhete')
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const player = await context.newPage()
  const areas = player.getByRole('navigation', { name: 'Áreas do jogador' })
  await player.goto(`/player.html?code=${codigo}#entrada=${bilhete}`)
  await expect(areas).toBeVisible()
  await player.reload()
  await expect(areas).toBeVisible()
  bot.send({ type: 'bot_recompensa', personagem: 'Aurelio Calopsittus', xp: 20, dinheiro: 50 })
  await expect(player.getByRole('status', { name: 'Recompensa' })).toContainText('20 de XP e 50 ₾')
  await player.screenshot({ path: test.info().outputPath('recompensa.png') })
  await player.getByRole('button', { name: 'Fechar recompensa' }).click()
  await expect(player.getByRole('status', { name: 'Recompensa' })).toBeHidden()
  await context.close()

  const other = await browser.newContext({ serviceWorkers: 'block' })
  const stranger = await other.newPage()
  await stranger.goto(`/player.html?code=${codigo}#entrada=${bilhete}`)
  await expect(stranger.getByRole('alert')).toContainText('já foi usado')
  await expect(stranger.getByRole('button', { name: /Aurelio/ })).toBeVisible()
  await other.close()
  bot.ws.close()
})

test('o Mestre cola o código do Discord uma vez e pode desligar', async ({ page }) => {
  const statuses: Record<string, object> = {
    discord_pair: { isPaired: true, isBotHere: false, opensInternet: true, name: 'Sexta' },
    discord_unpair: { isPaired: false, isBotHere: false, opensInternet: false },
  }
  await page.routeWebSocket(/localhost:3001/, socket => {
    const server = socket.connectToServer()
    server.onMessage(message => {
      const content = JSON.parse(String(message))
      socket.send(JSON.stringify(content.type === 'host_welcome' ? { ...content, discord: statuses.discord_unpair } : content))
    })
    socket.onMessage(message => {
      const discord = statuses[JSON.parse(String(message)).type]
      if (discord) socket.send(JSON.stringify({ type: 'discord_status', discord }))
      else server.send(message)
    })
  })
  await openMasterTable(page)
  await goToSection(page, 'Servidor')
  await page.getByLabel('Código do Discord').fill('mesa1.codigo')
  await page.getByRole('button', { name: 'Ligar ao Discord' }).click()
  await expect(page.getByText('Ligada como Sexta')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Abrir para a internet sozinha/ })).toBeChecked()
  await page.getByRole('button', { name: 'Desligar do Discord' }).click()
  await expect(page.getByLabel('Código do Discord')).toBeVisible()
})
