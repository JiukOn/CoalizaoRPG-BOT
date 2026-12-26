import { randomUUID } from 'node:crypto'
import { venceDificuldade } from '@coalizao/compartilhado/d20.ts'
import type { AskedRoll, RollRequest, RollRequestInput } from '../protocol/rollRequests.ts'
import type { RollClass } from '../rules/dice.ts'
import { findOwnHero } from './gameState.ts'
import { runPlayerAction } from './playerActions.ts'
import type { Client, Room } from './room.ts'

const KEPT_REQUESTS = 6

const idOf = ({ characterId }: Client) => String(characterId)

const isWaitingFor = (player: Client) => ({ heroes }: RollRequest) => heroes.some(hero => hero.id === idOf(player) && hero.total === undefined)

const isSuccess = (difficulty: number, total: number, type: RollClass['type'] | undefined) =>
  venceDificuldade(type === 'critical' ? 'critico' : type === 'disaster' ? 'desastre' : 'normal', total, difficulty)

export function tellRollRequests(room: Room, player: Client) {
  const requests = room.rollRequests.filter(isWaitingFor(player))
    .map(({ id, attribute, mode, reason }): AskedRoll => ({ id, attribute, mode, reason }))
  room.send(player, { type: 'roll_requests', requests })
}

export function showRollRequests(room: Room, problem = '') {
  room.toHost({ type: 'roll_requests', requests: room.rollRequests, problem })
}

export function requestRoll(room: Room, { playerIds, ...request }: RollRequestInput) {
  const chosen = room.players().filter(player => findOwnHero(room.gameState, player.characterId)
    && (playerIds.length === 0 || playerIds.includes(player.playerId)))
  if (chosen.length === 0) return showRollRequests(room, 'Nenhum desses jogadores está com o herói na mesa.')
  const heroes = chosen.map(player => ({ id: idOf(player), name: player.playerName }))
  room.rollRequests = [{ ...request, id: randomUUID(), heroes }, ...room.rollRequests].slice(0, KEPT_REQUESTS)
  for (const player of room.players()) tellRollRequests(room, player)
  showRollRequests(room)
}

export function cancelRollRequest(room: Room, id: string) {
  room.rollRequests = room.rollRequests.filter(request => request.id !== id)
  for (const player of room.players()) tellRollRequests(room, player)
  showRollRequests(room)
}

export function answerRollRequest(room: Room, player: Client, id: string, tendency: string | null | undefined) {
  const request = room.rollRequests.filter(isWaitingFor(player)).find(other => other.id === id)
  if (!request) return tellRollRequests(room, player)
  const { attribute, mode, reason, difficulty } = request
  const card = runPlayerAction(room, player, { kind: 'attribute', attribute, mode, tendency, reason })?.lines[0]?.roll
  if (!card) return
  const result = {
    total: card.result,
    ...(difficulty !== null && { isSuccess: isSuccess(difficulty, card.result, card.classification?.type) }),
  }
  room.rollRequests = room.rollRequests.map(other => other === request
    ? { ...request, heroes: request.heroes.map(hero => hero.id === idOf(player) ? { ...hero, ...result } : hero) }
    : other)
  tellRollRequests(room, player)
  showRollRequests(room)
}
