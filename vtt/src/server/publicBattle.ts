import type { CombateDaMesa, CombateFeito, PedidoDeCombate } from '@coalizao/compartilhado/mensagens.ts'
import { getCurrentHp, getMaxHp } from '../rules/attributes.ts'
import type { MapState } from '../rules/mapPatch.ts'
import { getI18nText } from '../rules/text.ts'
import { findEntityKey, isHero, ownsEntity, tableIdOf, type GameState } from './gameState.ts'
import { findHeroByCharacter } from './heroes.ts'
import { visibleKeysFor } from './playerView.ts'
import type { Client, Room } from './room.ts'

interface Table {
  gameState: GameState | null
  mapState: MapState | null
  players: () => Pick<Client, 'characterId' | 'account'>[]
}

const HIDDEN_NAME = 'Oculto'
const MAX_NAME = 180

const simplify = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

function visibleToAll({ gameState, mapState, players }: Table): Set<string> {
  const views = players().map(({ characterId }) => visibleKeysFor(gameState, mapState, characterId))
  const [first = visibleKeysFor(gameState, mapState, null), ...others] = views
  return new Set([...first].filter(key => others.every(view => view.has(key))))
}

function listFighters(table: Table) {
  const { gameState } = table
  if (!gameState?.isFighting) return []
  const visible = visibleToAll(table)
  const used = new Set<string>()
  return (gameState.order ?? []).map(entry => {
    const key = findEntityKey(gameState, tableIdOf(entry))
    const entity = key === null ? entry : gameState.entityMap[key]!
    const realName = (getI18nText(entity.name) || 'Sem nome').slice(0, MAX_NAME)
    const isVisible = key !== null && visible.has(key)
    let name = realName
    if (isVisible) {
      for (let count = 2; used.has(simplify(name)); count++) name = `${realName} ${count}`
      used.add(simplify(name))
    }
    return { entry, entity, name, isVisible, id: String(tableIdOf(entry)) }
  })
}

export function viewBattle(table: Table): CombateDaMesa | null {
  const fighters = listFighters(table)
  if (fighters.length === 0) return null
  const { round, currentIndex } = table.gameState!
  return {
    rodada: Math.max(1, Math.trunc(round ?? 1)),
    vez: Math.min(fighters.length - 1, Math.max(0, Math.trunc(currentIndex ?? 0))),
    participantes: fighters.slice(0, 200).map(({ entry, entity, name, isVisible }) => {
      if (!isVisible) return { nome: HIDDEN_NAME, heroi: false, oculto: true }
      const heroi = isHero(entity)
      const conta = heroi ? table.players().find(({ characterId }) => ownsEntity(characterId, entity))?.account : undefined
      const total = Number(entry.initiativeTotal)
      return {
        nome: name,
        heroi,
        ...(Number.isFinite(total) && { resultado: total }),
        ...(heroi && { vida: { atual: getCurrentHp(entity), maxima: getMaxHp(entity) } }),
        ...(conta && { conta }),
      }
    }),
  }
}

function findTarget(room: Room, { acao, alvo }: { acao: string, alvo: string }): string | undefined {
  if (acao === 'entrar') {
    const hero = findHeroByCharacter(room.roster, room.gameState, alvo)
    const seated = Object.values(room.gameState?.entityMap ?? {}).find(entity => hero && ownsEntity(hero.id, entity))
    return seated && String(tableIdOf(seated))
  }
  const named = listFighters(room).filter(({ name }) => simplify(name) === simplify(alvo))
  const seen = named.find(({ isVisible }) => isVisible)
  return (seen ?? (acao === 'defesa' ? undefined : named[0]))?.id
}

export function orderBattle(room: Room, bot: Client, message: PedidoDeCombate) {
  const { pedido, ordem } = message
  const refuse = (texto: string) => room.send(bot, { type: 'bot_combate_feito', pedido, texto, falhou: true } satisfies CombateFeito)
  const [host] = room.hosts()
  if (!host) return refuse('A tela do Mestre está fechada no VTT.')
  if (!('alvo' in ordem)) return room.send(host, message)
  const alvo = findTarget(room, ordem)
  if (alvo === undefined) return refuse(ordem.acao === 'entrar' ? 'Seu personagem não está no mapa do VTT. Peça ao Mestre para colocar.' : 'Não há ninguém com esse nome na iniciativa.')
  return room.send(host, { ...message, ordem: { ...ordem, alvo } })
}
