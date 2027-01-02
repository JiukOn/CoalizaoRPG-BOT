import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { novaChave, provar } from '@coalizao/compartilhado/ligacao.ts'
import WebSocket from 'ws'
import { createTickets } from './tickets.ts'

interface Message {
  type: string
  code?: string
  sessionCode?: string
  playerId?: string
  resumeToken?: string
  players?: { id: string, name: string }[]
  characters?: object[]
  gameState?: { entityMap: Record<string, { hp?: number }> }
  data?: Record<string, unknown>
  [key: string]: unknown
}

const link = { mesa: 'mesa-de-teste', nome: 'Quinta', webhookId: '123456', webhookToken: 'a'.repeat(60), mensagemId: '654321', chave: novaChave() }
const hero = { id: 'ana', name: 'Ana', password: '1234' }
const state = {
  order: [],
  entityMap: {
    1: { id: 'ana', tableId: 1, name: 'Ana', classId: 'monk', hp: 10, password: '1234' },
    2: { id: 'boss', tableId: 2, name: 'Chefe', entityType: 'creature', hp: 50 },
  },
}

let server: ChildProcess
let folder: string
let url: string
let sockets: WebSocket[] = []

function findFreePort(): Promise<number> {
  return new Promise(resolve => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

async function connect(from?: string) {
  const ws = new WebSocket(url, from ? { headers: { 'X-Forwarded-For': from } } : {})
  sockets.push(ws)
  const inbox: Message[] = []
  let wake = () => {}
  ws.on('message', raw => {
    inbox.push(JSON.parse(String(raw)))
    wake()
  })
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  const next = async (type: string): Promise<Message> => {
    for (;;) {
      const index = inbox.findIndex(message => message.type === type)
      if (index !== -1) return inbox.splice(index, 1)[0]!
      await new Promise<void>(resolve => { wake = resolve })
    }
  }
  return { ws, next, send: (message: Message) => ws.send(JSON.stringify(message)) }
}

async function openTable() {
  const master = await connect()
  master.send({ type: 'host_hello' })
  const welcome = await master.next('host_welcome')
  master.send({ type: 'roster_update', characters: [hero] })
  master.send({ type: 'game_state_update', data: structuredClone(state) })
  return { master, welcome, code: welcome.sessionCode as string }
}

async function enterWith(campaignCode: string, credential: object, from?: string) {
  const player = await connect(from)
  player.send({ type: 'join', campaignCode, ...credential })
  return player
}

async function join(campaignCode: string, extra = {}) {
  return enterWith(campaignCode, { pass: createTickets(() => link.chave).createPass({ heroId: 'ana' }), ...extra })
}

async function joinAsBot(key = link.chave) {
  const bot = await connect('203.0.113.9')
  bot.send({ type: 'bot_ola', mesa: link.mesa, desafio: 'nosso' })
  const { desafio, prova } = await bot.next('bot_desafio')
  expect(prova).toBe(provar(link.chave, 'vtt', 'nosso', String(desafio)))
  bot.send({ type: 'bot_prova', prova: provar(key, 'bot', String(desafio), 'nosso') })
  return bot
}

beforeAll(async () => {
  const port = await findFreePort()
  folder = mkdtempSync(path.join(tmpdir(), 'vtt-mesa-'))
  writeFileSync(path.join(folder, 'discord.json'), JSON.stringify({ link, opensInternet: false }))
  url = `ws://127.0.0.1:${port}`
  server = spawn(process.execPath, ['src/server/index.ts'], { env: { ...process.env, PORT: String(port), VTT_DATA_DIR: folder, MASTER_PASSWORD: '' }, stdio: 'ignore' })
  while (!await fetch(`http://127.0.0.1:${port}/api/status`).then(({ ok }) => ok, () => false)) await wait(100)
}, 20_000)

afterEach(async () => {
  await Promise.all(sockets.filter(ws => ws.readyState !== WebSocket.CLOSED).map(ws => new Promise(resolve => {
    ws.once('close', resolve)
    ws.close()
  })))
  sockets = []
})

afterAll(async () => {
  const stopped = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGKILL')
  await stopped
  rmSync(folder, { recursive: true, force: true })
})

describe('mesa no servidor', () => {
  it('entrega e recebe a cópia da campanha só com a senha de uso único do bot', async () => {
    const site = url.replace('ws', 'http')
    const outsider = { 'X-Forwarded-For': '203.0.113.9' }
    const backup = { app: 'vtt-coalizao', format: 2, exportedAt: '2026-12-26T00:00:00.000Z', tables: { notes: [{ id: 1, text: 'O traidor é o Aladin' }] }, storage: {} }
    const current = await (await fetch(`${site}/api/campaign`)).json() as { token: string | null, backup: typeof backup | null }
    if (!current.backup) {
      const saved = await fetch(`${site}/api/campaign`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: null, backup }) })
      expect(saved.status).toBe(200)
    }

    const bot = await joinAsBot()
    const askPass = async () => {
      bot.send({ type: 'bot_copia_pedir', pedido: 'p1' })
      const { senha, versao } = await bot.next('bot_copia_senha')
      expect(versao).toMatch(/^[\da-f-]{36}:\d+$/)
      return { ...outsider, Authorization: `Bearer ${String(senha)}` }
    }
    const copy = `${site}/api/campaign-copy`
    expect((await fetch(copy, { headers: outsider })).status).toBe(403)
    const pass = await askPass()
    const answer = await fetch(copy, { headers: pass })
    expect(answer.headers.get('content-type')).toContain('application/gzip')
    const zipped = Buffer.from(await answer.arrayBuffer())
    expect(JSON.parse(gunzipSync(zipped).toString()).tables).toEqual(backup.tables)
    expect((await fetch(copy, { headers: pass })).status).toBe(403)

    const send = async (body: Buffer) => fetch(copy, { method: 'PUT', headers: { ...await askPass(), 'Content-Type': 'application/gzip' }, body: new Uint8Array(body) })
    expect((await send(gzipSync('{"app":"outro"}'))).status).toBe(400)
    expect((await send(Buffer.from('nada'))).status).toBe(400)
    const { file } = await (await send(zipped)).json() as { file: string }
    const copies = path.join(folder, 'copias')
    expect(readdirSync(copies).filter(name => name.startsWith('da-nuvem'))).toEqual([file])
    expect(JSON.parse(readFileSync(path.join(copies, file), 'utf8')).tables).toEqual(backup.tables)
  })

  it('protege as fichas e só aceita o que o jogador pode pedir', async () => {
    const { master, code } = await openTable()
    const wrong = await join(code, { pass: 'x.y' })
    expect((await wrong.next('error')).code).toBe('invalid_ticket')

    const player = await join(code)
    const welcome = await player.next('welcome')
    expect(JSON.stringify(welcome)).not.toContain('1234')
    expect(welcome.gameState?.entityMap[2]?.hp).toBeUndefined()

    player.send({ type: 'token_move', data: { id: 2, changes: { hp: 0 } } })
    expect((await player.next('error')).code).toBe('not_owner')
    player.send({ type: 'token_move', data: { id: 1, changes: { mapX: 7, hp: 99, password: 'hack' } } })
    expect((await master.next('token_move')).data).toEqual({ id: 1, changes: { mapX: 7 } })
    player.send({ type: 'attack_request', data: { targetId: 2, attackType: 'melee' } })
    expect((await player.next('attack_result')).data).toMatchObject({ defender: 'Chefe' })

    player.send({ type: 'dice_roll', data: { diceType: '1d20', result: 999 } })
    player.send({ type: 'player_action', data: { kind: 'roll', sides: 20 } })
    const [line] = (await player.next('action_result')).data?.lines as { roll: { result: number } }[]
    expect((await master.next('dice_roll')).data).toMatchObject({ playerName: 'Ana', result: line?.roll.result })

    master.send({ type: 'award_xp', data: { amount: 5 } })
    expect((await master.next('token_move')).data).toEqual({ id: 1, changes: { xp: 5 } })
    await player.next('award_xp')
    player.ws.close()
    await master.next('player_left')
  })

  it('conta ao Mestre que voltou quem já está na mesa', async () => {
    const { master, welcome, code } = await openTable()
    expect(welcome.players).toEqual([])
    const player = await join(code)
    const { playerId } = await player.next('welcome')
    master.ws.close()
    const back = await openTable()
    expect(back.welcome.players).toEqual([{ id: playerId, name: 'Ana' }])
    player.ws.close()
    await back.master.next('player_left')
  })

  it('deixa o jogador voltar por cima de uma conexão velha', async () => {
    const { master, code } = await openTable()
    const first = await join(code)
    const { resumeToken, playerId } = await first.next('welcome')
    const duplicate = await join(code)
    expect((await duplicate.next('error')).code).toBe('already_online')
    const resumed = await join(code, { resumeToken })
    expect((await resumed.next('welcome')).playerId).toBe(playerId)
    resumed.ws.close()
    await master.next('player_left')
  })

  it('confere usuário e senha com o bot, nunca mostra os heróis e deixa voltar com o bot fora', async () => {
    const { master, code } = await openTable()
    const login = { username: 'ana', password: 'lua#2027' }
    const offline = await enterWith(code, login, '198.51.100.20')
    expect((await offline.next('error')).code).toBe('bot_offline')

    const bot = await joinAsBot()
    await bot.next('bot_mesa')
    const player = await enterWith(code, { ...login, characterId: 'boss', playerName: 'Chefe' }, '198.51.100.20')
    const asked = await bot.next('bot_login')
    expect(asked).toMatchObject({ usuario: 'ana', senha: 'lua#2027' })
    expect(JSON.stringify(asked)).not.toContain('198.51')
    bot.send({ type: 'bot_login_feito', pedido: asked.pedido, situacao: 'certo', personagem: 'Ana', conta: 'c1' })
    expect(await player.next('welcome')).toMatchObject({ characterId: 'ana', playerName: 'Ana' })
    player.ws.close()
    await master.next('player_left')

    const unlinked = await enterWith(code, { username: 'bruno', password: 'sol#2027' }, '198.51.100.21')
    bot.send({ type: 'bot_login_feito', pedido: (await bot.next('bot_login')).pedido, situacao: 'certo', personagem: 'Bruno' })
    expect((await unlinked.next('error')).code).toBe('hero_missing')

    bot.ws.close()
    await expect.poll(async () => ((await master.next('discord_status')).discord as { isBotHere: boolean }).isBotHere).toBe(false)
    const back = await enterWith(code, login, '198.51.100.20')
    expect((await back.next('welcome')).characterId).toBe('ana')
    back.ws.close()
    await master.next('player_left')

    const list = await connect()
    list.send({ type: 'get_characters', campaignCode: code })
    expect((await list.next('error')).code).toBe('invalid_message')
  })

  it('barra quem tenta adivinhar a senha e deixa entrar quem está em outro lugar', async () => {
    const { master, code } = await openTable()
    const bot = await joinAsBot()
    await bot.next('bot_mesa')
    const guesser = await connect('198.51.100.1')
    const guess = (password: string) => guesser.send({ type: 'join', campaignCode: code, username: 'Ana', password })
    for (let count = 0; count < 5; count++) {
      guess(String(count))
      bot.send({ type: 'bot_login_feito', pedido: (await bot.next('bot_login')).pedido, situacao: 'errado' })
      expect((await guesser.next('error')).code).toBe('wrong_password')
    }
    guess('lua#2027')
    expect((await guesser.next('error')).code).toBe('too_many_attempts')
    const owner = await enterWith(code, { username: 'Ana', password: 'lua#2027' }, '198.51.100.22')
    bot.send({ type: 'bot_login_feito', pedido: (await bot.next('bot_login')).pedido, situacao: 'certo', personagem: 'Ana' })
    expect((await owner.next('welcome')).characterId).toBe('ana')
    owner.ws.close()
    await master.next('player_left')
  })

  it('barra quem tenta adivinhar o código da mesa', async () => {
    const guesser = await connect('198.51.100.2')
    const codes: (string | undefined)[] = []
    for (let count = 0; count < 21; count++) {
      guesser.send({ type: 'join', campaignCode: `X${count}` })
      codes.push((await guesser.next('error')).code)
    }
    expect(codes.slice(0, 20)).toEqual(Array(20).fill('invalid_code'))
    expect(codes[20]).toBe('too_many_attempts')
  })

  it('só grava registros de quem está na mesa ou do Mestre', async () => {
    const { code } = await openTable()
    const base = url.replace('ws', 'http')
    const post = (path: string, body: object, headers = {}) => fetch(`${base}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
    }).then(({ status }) => status)
    const far = { 'X-Forwarded-For': '198.51.100.3' }
    const dice = { session_code: code, author: 'Ana', dice_type: 'd20', result: 9, bonus: 0, total: 9 }
    const errors = [{ message: 'teste', timestamp: '' }]
    expect(await post('/api/engine/db/log-dice', dice, far)).toBe(403)
    expect(await post('/api/engine/db/log-dice', dice)).toBe(200)
    expect(await post('/api/save-error-log', { errors }, far)).toBe(403)
    expect(await post('/api/save-error-log', { code, errors }, far)).toBe(200)
  })

  it('não abre para a internet a pedido de um jogador ou de quem ainda está na porta', async () => {
    const { master, code } = await openTable()
    const player = await join(code)
    await player.next('welcome')
    const stranger = await connect('198.51.100.4')
    for (const guest of [player, stranger]) {
      guest.send({ type: 'internet_open' })
      expect((await guest.next('error')).code).toBe('invalid_message')
    }
    master.ws.close()
    expect((await openTable()).welcome.internet).toEqual({ state: 'closed' })
    player.ws.close()
  })

  it('conta ao Mestre o que os jogadores fizeram enquanto ele estava fora', async () => {
    const { master, code } = await openTable()
    const player = await join(code)
    await player.next('welcome')
    master.ws.close()
    await wait(100)
    player.send({ type: 'token_move', data: { id: 1, changes: { mapX: 42 } } })
    player.send({ type: 'chat_message', text: 'Cadê o Mestre?' })
    await player.next('chat_message')
    const back = await openTable()
    expect((await back.master.next('token_move')).data).toEqual({ id: 1, changes: { mapX: 42 } })
    expect((await back.master.next('chat_message')).text).toBe('Cadê o Mestre?')
    player.ws.close()
    await back.master.next('player_left')
  })

  it('o teste pedido esconde a dificuldade do jogador e conta o resultado ao Mestre', async () => {
    const { master, code } = await openTable()
    await master.next('roll_requests')
    const player = await join(code)
    await player.next('welcome')
    expect((await player.next('roll_requests')).requests).toEqual([])
    master.send({ type: 'roll_request', data: { playerIds: [], attribute: 'frc', mode: 'normal', reason: 'Abrir a porta', difficulty: 60 } })
    const { requests: [asked] } = await player.next('roll_requests') as unknown as { requests: { id: string }[] }
    expect(asked).toEqual({ id: expect.any(String), attribute: 'frc', mode: 'normal', reason: 'Abrir a porta' })
    await master.next('roll_requests')
    player.send({ type: 'roll_request_answer', id: asked!.id })
    expect(JSON.stringify(await player.next('action_result'))).toContain('Abrir a porta')
    expect((await player.next('roll_requests')).requests).toEqual([])
    const { requests } = await master.next('roll_requests') as unknown as { requests: { difficulty: number, heroes: { name: string, total: number, isSuccess: boolean }[] }[] }
    expect(requests[0]).toMatchObject({ difficulty: 60, heroes: [{ name: 'Ana', total: expect.any(Number), isSuccess: expect.any(Boolean) }] })
    player.send({ type: 'roll_request_answer', id: asked!.id })
    expect((await player.next('roll_requests')).requests).toEqual([])
  })

  it('recusa um bot sem a chave da ligação', async () => {
    const { master } = await openTable()
    const intruder = await joinAsBot(novaChave())
    expect((await intruder.next('error')).code).toBe('bot_refused')
    master.ws.close()
  })

  it('conta ao bot só o que é público e deixa o jogador entrar pelo Discord uma vez', async () => {
    const { master, code } = await openTable()
    const bot = await joinAsBot()
    expect(await bot.next('bot_mesa')).toMatchObject({ codigo: code, mestre: true, jogadores: [] })
    expect((await master.next('discord_status')).discord).toMatchObject({ isBotHere: true, name: 'Quinta' })

    bot.send({ type: 'bot_entrada', pedido: '1', personagem: 'Chefe' })
    expect(await bot.next('bot_bilhete')).toEqual({ type: 'bot_bilhete', pedido: '1', situacao: 'sem_heroi' })
    bot.send({ type: 'bot_entrada', pedido: '2', personagem: 'ÁNA' })
    const { bilhete: ticket } = await bot.next('bot_bilhete')

    const enter = async (credential: object) => {
      const player = await connect('198.51.100.7')
      player.send({ type: 'join', campaignCode: code, ...credential })
      return player
    }
    const player = await enter({ ticket, characterId: 'boss' })
    const { characterId, playerName, pass } = await player.next('welcome')
    expect({ characterId, playerName }).toEqual({ characterId: 'ana', playerName: 'Ana' })
    expect((await bot.next('bot_mesa')).jogadores).toEqual(['Ana'])

    player.send({ type: 'player_action', data: { kind: 'roll', sides: 20, label: 'Segredo', secret: true } })
    player.send({ type: 'player_action', data: { kind: 'roll', sides: 20, label: 'Salto' } })
    const roll = await bot.next('bot_rolagem')
    expect(roll).toMatchObject({ quem: 'Ana', texto: expect.stringContaining('Salto') })
    expect(JSON.stringify(roll)).not.toContain('Segredo')

    player.ws.close()
    await master.next('player_left')
    expect((await (await enter({ ticket })).next('error')).code).toBe('invalid_ticket')
    const back = await enter({ pass })
    expect((await back.next('welcome')).characterId).toBe('ana')
    back.ws.close()
    await master.next('player_left')
  })

  it('mostra a todos a rolagem feita no Discord e a recompensa só a quem ganhou', async () => {
    const { master, code } = await openTable()
    const bot = await joinAsBot()
    const player = await join(code)
    await player.next('welcome')
    bot.send({ type: 'bot_rolou', quem: 'Ana', texto: 'Rolou 1d20: 12' })
    expect(await player.next('chat_message')).toMatchObject({ sender: 'Ana (Discord)', text: 'Rolou 1d20: 12' })
    expect(await master.next('chat_message')).toMatchObject({ sender: 'Ana (Discord)' })
    bot.send({ type: 'bot_recompensa', personagem: 'Outro', xp: 1, dinheiro: 0 })
    bot.send({ type: 'bot_recompensa', personagem: 'ana', xp: 20, dinheiro: 50 })
    expect((await player.next('sheet_reward')).data).toEqual({ xp: 20, money: 50 })
    player.ws.close()
    await master.next('player_left')
  })

  it('manda as imagens dos personagens por endereço, e não dentro de cada mensagem', async () => {
    const { master, code } = await openTable()
    const picture = Buffer.from('imagem de teste')
    const pictured = structuredClone(state) as { order: object[], entityMap: Record<string, object> }
    pictured.entityMap[1] = { ...pictured.entityMap[1], avatar: `data:image/webp;base64,${picture.toString('base64')}` }
    master.send({ type: 'game_state_update', data: pictured })
    const player = await join(code)
    const { avatar } = (await player.next('welcome')).gameState?.entityMap[1] as { avatar: string }
    expect(avatar).toMatch(/^\/api\/map-image\/\w{64}$/)
    const response = await fetch(`${url.replace('ws', 'http')}${avatar}`)
    expect(Buffer.from(await response.arrayBuffer())).toEqual(picture)
    player.ws.close()
    await master.next('player_left')
  })

  it('conta o combate ao bot sem inimigos escondidos e leva os pedidos ao Mestre', async () => {
    const { master, code } = await openTable()
    const bot = await joinAsBot()
    expect((await bot.next('bot_combate')).combate).toBeNull()
    const wolf = (tableId: number, extra = {}) => ({ id: `w${tableId}`, tableId, name: 'Lobo', entityType: 'creature', hp: 33, ...extra })
    const entityMap = { ...structuredClone(state.entityMap), 3: wolf(3, { stealth: { active: true, level: 'hidden' } }), 4: wolf(4), 5: wolf(5) }
    const order = [3, 1, 4, 5].map((id, index) => ({ id, name: `n${id}`, initiativeTotal: 20 - index }))
    master.send({ type: 'game_state_update', data: { entityMap, order, round: 2, currentIndex: 1, isFighting: true } })
    const { combate } = await bot.next('bot_combate') as unknown as { combate: { participantes: { nome: string }[] } }
    expect(combate).toMatchObject({ rodada: 2, vez: 1 })
    expect(combate.participantes.map(({ nome }) => nome)).toEqual(['Oculto', 'Ana', 'Lobo', 'Lobo 2'])
    expect(JSON.stringify(combate)).not.toContain('33')
    expect(combate.participantes[0]).toEqual({ nome: 'Oculto', heroi: false, oculto: true })

    const ask = (pedido: string, ordem: object) => bot.send({ type: 'bot_combate_pedir', pedido, ordem })
    ask('a', { acao: 'cura', alvo: 'lobo 2', valor: 3 })
    expect((await master.next('bot_combate_pedir')).ordem).toMatchObject({ alvo: '5' })
    ask('b', { acao: 'entrar', alvo: 'Ana' })
    expect((await master.next('bot_combate_pedir')).ordem).toMatchObject({ alvo: '1' })
    master.send({ type: 'bot_combate_feito', pedido: 'b', texto: 'ok' })
    expect(await bot.next('bot_combate_feito')).toMatchObject({ pedido: 'b', texto: 'ok' })
    ask('c', { acao: 'defesa', alvo: 'Ninguém', atributo: 'FRC' })
    expect(await bot.next('bot_combate_feito')).toMatchObject({ pedido: 'c', falhou: true })
    const ana = await join(code)
    await ana.next('welcome')
    ana.send({ type: 'bot_combate_feito', pedido: 'x', texto: 'mentira' })
    expect((await ana.next('error')).code).toBe('invalid_message')
  })

})
