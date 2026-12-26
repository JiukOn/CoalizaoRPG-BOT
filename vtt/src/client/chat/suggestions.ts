import type { NomesDoCatalogo } from '@coalizao/compartilhado/mensagens.ts'
import { ATTRIBUTE_KEYS } from '../../rules/attributes.ts'

export interface Suggestion {
  label: string
  hint?: string
  text: string
}

export interface Suggested {
  options: Suggestion[]
  isCommand: boolean
}

interface Choice {
  value: string
  hint?: string
  isFinal?: boolean
}

export interface ChatContext {
  isMaster: boolean
  names: string[]
  catalog: NomesDoCatalogo | null
  tabs: string[]
}

interface Command {
  name: string
  hint: string
  aliases?: string[]
  only?: 'player' | 'master'
  needsBot?: boolean
  canBePublic?: boolean
  choices?: (context: ChatContext, written: string) => Choice[]
}

const MOST_OPTIONS = 30
const NONE: Suggested = { options: [], isCommand: false }
const PAGES = ['resumo', 'atributos', 'equipamento', 'inventario', 'habilidades']
const EVERYONE: Choice = { value: 'todos', hint: 'Mostra a resposta para a mesa', isFinal: false }

const simplify = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const asChoices = (values: string[] = []): Choice[] => values.map(value => ({ value }))

function dice({ isMaster }: ChatContext, written: string): Choice[] {
  if (written.includes(' ')) return []
  return [
    { value: '1d20', hint: 'Um dado de teste' },
    { value: '1d4', hint: 'Dano e efeitos' },
    ...(isMaster ? [] : ATTRIBUTE_KEYS.map(key => ({ value: `1d20+${key}`, hint: `Soma o seu bônus de ${key.toUpperCase()}` }))),
  ]
}

function whisperTo({ names }: ChatContext): Choice[] {
  return names.map(value => ({ value, isFinal: false }))
}

function sheets({ isMaster, tabs }: ChatContext, written: string): Choice[] {
  if (!isMaster) return asChoices(PAGES)
  const tab = tabs.find(name => simplify(written).startsWith(`${simplify(name)} `))
  return tab ? PAGES.map(page => ({ value: `${tab} ${page}` })) : tabs.map(value => ({ value, isFinal: false }))
}

export const COMMANDS: Command[] = [
  { name: 'r', aliases: ['roll'], hint: 'Rola dados, como 1d20+3', choices: dice },
  { name: 'gmroll', aliases: ['blind'], hint: 'Rola em segredo, só o Mestre vê', choices: dice },
  { name: 'w', aliases: ['whisper'], hint: 'Sussurra para alguém', choices: whisperTo },
  { name: 'oraculo', hint: 'Pergunta ao Oráculo', needsBot: true, canBePublic: true, choices: () => [
    { value: 'memoria', hint: 'O que ele lembra da conversa' },
    { value: 'esquecer', hint: 'Apaga essa memória' },
  ] },
  { name: 'ficha', hint: 'Mostra a ficha da planilha', needsBot: true, choices: sheets },
  { name: 'item', hint: 'Detalhes de um item', needsBot: true, canBePublic: true, choices: ({ catalog }) => asChoices(catalog?.itens) },
  { name: 'habilidade', hint: 'O que uma habilidade faz', needsBot: true, canBePublic: true, choices: ({ catalog }) => asChoices(catalog?.habilidades) },
  { name: 'efeito', hint: 'O que um efeito faz', needsBot: true, canBePublic: true, choices: ({ catalog }) => asChoices(catalog?.efeitos) },
  { name: 'lista', hint: 'Abre uma lista do catálogo', needsBot: true, canBePublic: true, choices: ({ catalog }) => asChoices(catalog?.listas) },
  { name: 'ia', hint: 'Mostra as suas chaves de IA', needsBot: true },
  { name: 'oposto', aliases: ['opposed'], hint: 'Compara dois testes: Ana +3 vs Lobo +1', only: 'player', choices: () => [] },
  { name: 'clear', aliases: ['limpar'], hint: 'Limpa o seu histórico', only: 'player' },
  { name: 'ping', hint: 'Mede a conexão', only: 'player' },
  { name: 'help', aliases: ['ajuda'], hint: 'Explica todos os comandos' },
]

function rank(value: string, written: string): number {
  const text = simplify(value)
  if (text.startsWith(written)) return 0
  if (text.includes(` ${written}`)) return 1
  return text.includes(written) ? 2 : 3
}

function search<T>(entries: T[], written: string, nameOf: (entry: T) => string): T[] {
  const query = simplify(written).trimStart()
  return entries
    .map(entry => ({ entry, score: rank(nameOf(entry), query) }))
    .filter(({ score }) => score < 3)
    .sort((a, b) => a.score - b.score)
    .slice(0, MOST_OPTIONS)
    .map(({ entry }) => entry)
}

export function suggest(text: string, context: ChatContext): Suggested {
  const [, typed, gap, rest = ''] = /^\/(\S*)(\s+)?([\s\S]*)$/.exec(text) ?? []
  if (typed === undefined) return NONE
  const known = COMMANDS.filter(({ only, needsBot }) => (!only || (only === 'master') === context.isMaster) && (!needsBot || context.catalog))

  if (gap === undefined) {
    const query = simplify(typed)
    const found = known.filter(({ name, aliases = [] }) => [name, ...aliases].some(word => word.startsWith(query)))
    if (found.length === 1 && found[0]!.name === query && !found[0]!.choices) return NONE
    return { isCommand: true, options: found.map(({ name, hint, choices }) => ({ label: `/${name}`, hint, text: `/${name}${choices ? ' ' : ''}` })) }
  }

  const command = known.find(({ name, aliases = [] }) => [name, ...aliases].includes(simplify(typed)))
  if (!command?.choices) return NONE
  const isPublic = Boolean(command.canBePublic) && /^todos\s/i.test(rest)
  const written = isPublic ? rest.replace(/^todos\s+/i, '') : rest
  const start = `/${typed} ${isPublic ? 'todos ' : ''}`
  const choices = [
    ...(command.canBePublic && !isPublic ? [EVERYONE] : []),
    ...(isPublic && command.name === 'oraculo' ? [] : command.choices(context, written)),
  ]
  const options = search(choices, written, ({ value }) => value)
  if (options.length === 1 && options[0]!.isFinal !== false && simplify(options[0]!.value) === simplify(written)) return NONE
  return { isCommand: false, options: options.map(({ value, hint, isFinal }) => ({ label: value, hint, text: `${start}${value}${isFinal === false ? ' ' : ''}` })) }
}
