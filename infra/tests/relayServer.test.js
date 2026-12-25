import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import process from 'node:process'
import WebSocket from 'ws'

let relay
let url

function freePort() {
  return new Promise(resolve => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function connect() {
  const ws = new WebSocket(url)
  const inbox = []
  const waiting = []
  ws.on('message', raw => {
    inbox.push(JSON.parse(raw))
    waiting.splice(0).forEach(check => check())
  })
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  const next = type => new Promise(resolve => {
    const check = () => {
      const index = inbox.findIndex(m => m.type === type)
      if (index === -1) waiting.push(check)
      else resolve(inbox.splice(index, 1)[0])
    }
    check()
  })
  return { ws, next, send: msg => ws.send(JSON.stringify(msg)) }
}

beforeAll(async () => {
  const port = await freePort()
  url = `ws://127.0.0.1:${port}`
  relay = spawn('node', ['server/relay/index.js'], { env: { ...process.env, PORT: String(port) } })
  await new Promise(resolve => relay.stdout.once('data', resolve))
})

afterAll(() => relay.kill())

const hero = { id: 'ana', name: 'Ana', password: '1234' }
const state = {
  order: [],
  entityMap: {
    1: { id: 'ana', tableId: 1, name: 'Ana', classId: 'monk', hp: 10, password: '1234' },
    2: { id: 'boss', tableId: 2, name: 'Chefe', entityType: 'creature', hp: 50 },
  },
}

async function openRoom(sessionCode) {
  const host = await connect()
  host.send({ type: 'host_hello', sessionCode })
  const { hostToken } = await host.next('host_welcome')
  host.send({ type: 'roster_update', characters: [hero] })
  host.send({ type: 'game_state_update', data: state })
  return { host, hostToken }
}

async function join(campaignCode, extra = {}) {
  const player = await connect()
  player.send({ type: 'join', campaignCode, playerName: 'Ana', characterId: 'ana', characterPassword: '1234', ...extra })
  return player
}

describe('relay', () => {
  it('refuses a second host and keeps the room when the master reconnects', async () => {
    const { host, hostToken } = await openRoom('AAAAAA')
    const intruder = await connect()
    intruder.send({ type: 'host_hello', sessionCode: 'AAAAAA' })
    expect((await intruder.next('error')).code).toBe('room_taken')

    const closed = new Promise(resolve => host.ws.once('close', resolve))
    const back = await connect()
    back.send({ type: 'host_hello', sessionCode: 'AAAAAA', hostToken })
    await back.next('host_welcome')
    await closed

    const player = await join('AAAAAA')
    await player.next('welcome')
    expect((await back.next('player_joined')).playerName).toBe('Ana')
  })

  it('protects sheets and rejects changes to other entities', async () => {
    const { host } = await openRoom('BBBBBB')
    const wrong = await join('BBBBBB', { characterPassword: 'x' })
    expect((await wrong.next('error')).code).toBe('wrong_password')

    const player = await join('BBBBBB')
    const welcome = await player.next('welcome')
    expect(JSON.stringify(welcome)).not.toContain('1234')
    expect(welcome.gameState.entityMap[2].hp).toBeUndefined()

    player.send({ type: 'token_move', data: { id: 2, changes: { hp: 0 } } })
    expect((await player.next('error')).code).toBe('not_owner')
    player.send({ type: 'token_move', data: { id: 1, changes: { mapX: 7, hp: 99, password: 'hack' } } })
    expect((await host.next('token_move')).data).toEqual({ id: 1, changes: { mapX: 7 } })
    player.send({ type: 'attack_request', data: { targetId: 2, attackType: 'melee' } })
    expect((await player.next('attack_result')).data.defender).toBe('Chefe')

    player.send({ type: 'dice_roll', data: { diceType: '1d20', result: 999 } })
    expect((await player.next('error')).message).toBeTruthy()
    player.send({ type: 'player_action', data: { kind: 'roll', sides: 20 } })
    const { roll } = (await player.next('action_result')).data.lines[0]
    expect((await host.next('dice_roll')).data).toMatchObject({ playerName: 'Ana', result: roll.result })

    host.send({ type: 'award_xp', data: { amount: 5 } })
    expect((await host.next('token_move')).data).toEqual({ id: 1, changes: { xp: 5 } })
    await player.next('award_xp')
  })

  it('lets a player resume over a stale connection', async () => {
    await openRoom('CCCCCC')
    const first = await join('CCCCCC')
    const { resumeToken, playerId } = await first.next('welcome')
    const duplicate = await join('CCCCCC')
    expect((await duplicate.next('error')).code).toBe('already_online')
    const resumed = await join('CCCCCC', { resumeToken })
    expect((await resumed.next('welcome')).playerId).toBe(playerId)
  })
})
