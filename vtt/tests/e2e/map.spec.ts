import { expect, test, type Page } from '@playwright/test'
import { addToTable, goToSection, joinAsPlayer, openMasterTable } from './table.ts'

const heroSpot = (page: Page) => page.evaluate(() => {
  const [hero] = JSON.parse(localStorage.getItem('vtp_tableEntities') ?? '[]')
  return { x: hero.mapX, y: hero.mapY }
})

async function paintRedPicture(page: Page) {
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 200
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 400, 200)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  return Buffer.from(picture, 'base64')
}

test('o jogador baixa a imagem uma vez, vê o mapa inteiro e move o herói', async ({ page, browser, request }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Mapa')
  await page.locator('.map-empty input[type=file]').setInputFiles({ name: 'mapa.png', mimeType: 'image/png', buffer: await paintRedPicture(page) })
  await expect(page.locator('.map-empty')).toHaveCount(0)
  const { sessionCode } = await (await request.get('/api/status')).json()

  const phone = await browser.newContext()
  const player = await phone.newPage()
  const frames: string[] = []
  const downloads: string[] = []
  player.on('websocket', socket => socket.on('framereceived', ({ payload }) => frames.push(String(payload))))
  player.on('request', download => { if (download.url().includes('/api/map-image/')) downloads.push(download.url()) })
  await joinAsPlayer(player, sessionCode, 'Aurelio Calopsittus')

  const surface = player.getByTestId('player-map')
  const cornerColor = () => surface.locator('canvas').first().evaluate((canvas: HTMLCanvasElement) => (
    [...canvas.getContext('2d')!.getImageData(canvas.width - 25, Math.round(canvas.height / 2) + 30, 1, 1).data.slice(0, 3)]
  ))
  await expect.poll(async () => {
    const [red = 0, green = 0] = await cornerColor()
    return red > 200 && green < 80
  }).toBe(true)
  expect(downloads).toHaveLength(1)
  expect(frames.join('')).not.toContain('base64')

  frames.length = 0
  const before = await heroSpot(page)
  const box = (await surface.boundingBox())!
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await player.mouse.move(center.x, center.y)
  await player.mouse.down()
  await player.mouse.move(center.x + 150, center.y, { steps: 10 })
  await player.mouse.up()
  await expect.poll(async () => (await heroSpot(page)).x - before.x).toBeGreaterThan(100)
  await expect.poll(() => frames.filter(frame => frame.includes('"entity_update"')).length).toBeGreaterThan(0)
  expect(frames.filter(frame => frame.includes('"game_state"'))).toEqual([])
  expect(downloads).toHaveLength(1)
  await phone.close()
})

test('porta desenhada continua porta, e o aviso e a conversa do jogador chegam ao Mestre', async ({ page, browser, request }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Mapa')
  await page.getByRole('button', { name: 'Agora não' }).click()
  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext()
  const player = await phone.newPage()
  const frames: string[] = []
  player.on('websocket', socket => socket.on('framereceived', ({ payload }) => frames.push(String(payload))))
  await joinAsPlayer(player, sessionCode, 'Aurelio Calopsittus')

  await page.getByRole('button', { name: /^Parede/ }).click()
  await page.getByRole('button', { name: /^Porta/ }).click()
  await page.mouse.move(600, 300)
  await page.mouse.down()
  await page.mouse.move(600, 420, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => frames.findLast(frame => frame.includes('"wallSegments"')) ?? '').toContain('"isDoor":true')

  const signals = page.getByTestId('map-surface').locator(':scope > canvas')
  await expect(signals).toHaveCount(0)
  await player.getByRole('button', { name: 'Chamar atenção para o meu lugar' }).click()
  await expect(signals).toHaveCount(1)
  await expect(player.getByTestId('player-map').locator('canvas')).toHaveCount(3)
  await expect(player.getByTestId('player-map').locator('canvas')).toHaveCount(2)

  await player.getByRole('button', { name: 'Conversa' }).click()
  await player.locator('input[placeholder^="Escreva"], input[placeholder^="Mensagem"]').fill('Achei a chave')
  await player.keyboard.press('Enter')
  await expect(player.getByText('Achei a chave')).toBeVisible()
  await page.getByRole('button', { name: 'Conversa' }).click()
  await expect(page.getByText('Achei a chave')).toBeVisible()
  await phone.close()
})

test('o mapa aberto continua o mesmo ao trocar de aba, e o clima chega a quem entra depois', async ({ page, browser, request }) => {
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Mapa')
  await page.getByRole('button', { name: 'Agora não' }).click()
  await page.getByRole('button', { name: 'Mapa 1' }).click()
  await page.getByRole('button', { name: 'Novo mapa' }).click()
  await page.getByRole('button', { name: 'Renomear Mapa 2' }).click()
  await page.getByRole('textbox', { name: 'Nome do mapa' }).fill('Caverna')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Caverna', expanded: true }).click()

  await page.getByRole('button', { name: 'Mais ferramentas' }).click()
  await page.getByRole('button', { name: 'Clima e biomas' }).click()
  await page.getByRole('button', { name: 'Neve' }).click()
  await page.getByRole('button', { name: 'Fechar', exact: true }).last().click()
  await page.getByRole('button', { name: 'Escrever no mapa' }).click()
  await page.getByTestId('map-surface').click({ position: { x: 700, y: 500 } })
  await page.getByLabel('Texto').fill('Entrada')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('map-surface').getByText('Entrada')).toBeVisible()

  await goToSection(page, 'Itens')
  await goToSection(page, 'Mapa')
  await expect(page.getByRole('button', { name: 'Caverna' })).toBeVisible()
  await expect(page.getByTestId('map-surface').getByText('Entrada')).toBeVisible()

  const { sessionCode } = await (await request.get('/api/status')).json()
  const phone = await browser.newContext()
  const player = await phone.newPage()
  await joinAsPlayer(player, sessionCode, 'Aurelio Calopsittus')
  await expect(player.getByTestId('player-map').locator('canvas')).toHaveCount(3)
  await phone.close()
})

test('o Mestre usa o mapa com o dedo: arrasta a peça, abre o menu e muda a vida', async ({ browser }) => {
  const tablet = await browser.newContext({ hasTouch: true, viewport: { width: 1200, height: 800 } })
  const page = await tablet.newPage()
  await openMasterTable(page)
  await addToTable(page, 'Personagens', 'Aurelio Calopsittus')
  await goToSection(page, 'Mapa')
  await page.getByRole('button', { name: 'Agora não' }).click()
  const box = (await page.getByTestId('map-surface').boundingBox())!
  const finger = await tablet.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => (
    finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + box.x, y: y + box.y }] })
  )

  const before = await heroSpot(page)
  await touch('touchStart', before.x, before.y)
  for (let step = 1; step <= 5; step++) await touch('touchMove', before.x + step * 40, before.y + 100)
  await touch('touchEnd', 0, 0)
  await expect.poll(async () => (await heroSpot(page)).x - before.x).toBeGreaterThan(150)

  const after = await heroSpot(page)
  await touch('touchStart', after.x, after.y)
  await expect(page.getByRole('button', { name: 'Mudar a vida' })).toBeVisible()
  await touch('touchEnd', 0, 0)
  await page.getByRole('button', { name: 'Mudar a vida' }).click()
  await page.getByLabel('Valor').fill('2')
  await page.getByRole('button', { name: 'Dar dano' }).click()
  await expect(page.getByTestId('map-surface').getByText('-2', { exact: true })).toBeVisible()
  await tablet.close()
})
