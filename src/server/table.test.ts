import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'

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

async function join(campaignCode: string, extra = {}) {
  const player = await connect()
  player.send({ type: 'join', campaignCode, playerName: 'Ana', characterId: 'ana', characterPassword: '1234', ...extra })
  return player
}

beforeAll(async () => {
  const port = await findFreePort()
  folder = mkdtempSync(path.join(tmpdir(), 'vtt-mesa-'))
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
  it('protege as fichas e só aceita o que o jogador pode pedir', async () => {
    const { master, code } = await openTable()
    const wrong = await join(code, { characterPassword: 'x' })
    expect((await wrong.next('error')).code).toBe('wrong_password')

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

  it('barra quem tenta adivinhar a senha e deixa entrar quem está em outro lugar', async () => {
    const { master, code } = await openTable()
    const guesser = await connect('198.51.100.1')
    const guess = (characterPassword: string) => {
      guesser.send({ type: 'join', campaignCode: code, playerName: 'Ana', characterId: 'ana', characterPassword })
      return guesser.next('error')
    }
    for (let count = 0; count < 5; count++) expect((await guess(String(count))).code).toBe('wrong_password')
    expect((await guess('1234')).code).toBe('too_many_attempts')
    const owner = await join(code)
    expect((await owner.next('welcome')).characterId).toBe('ana')
    owner.ws.close()
    await master.next('player_left')
  })

  it('barra quem tenta adivinhar o código da mesa', async () => {
    const guesser = await connect('198.51.100.2')
    const codes: (string | undefined)[] = []
    for (let count = 0; count < 21; count++) {
      guesser.send({ type: 'get_characters', campaignCode: `X${count}` })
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
})
