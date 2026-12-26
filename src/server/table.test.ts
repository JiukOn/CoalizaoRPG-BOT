import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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

function findFreePort(): Promise<number> {
  return new Promise(resolve => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

async function connect() {
  const ws = new WebSocket(url)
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
  server = spawn(process.execPath, ['server/src/index.js'], { env: { ...process.env, PORT: String(port), VTT_DATA_DIR: folder, MASTER_PASSWORD: '' }, stdio: 'ignore' })
  while (!await fetch(`http://127.0.0.1:${port}/api/status`).then(({ ok }) => ok, () => false)) await wait(100)
}, 20_000)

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
    const { code } = await openTable()
    const first = await join(code)
    const { resumeToken, playerId } = await first.next('welcome')
    const duplicate = await join(code)
    expect((await duplicate.next('error')).code).toBe('already_online')
    const resumed = await join(code, { resumeToken })
    expect((await resumed.next('welcome')).playerId).toBe(playerId)
  })
})
