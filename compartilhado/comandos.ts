export const COMANDOS_DO_BOT = [
  'oraculo',
  'item',
  'habilidade',
  'efeito',
  'lista',
  'ficha',
  'ia',
] as const;

export type NomeDeComando = (typeof COMANDOS_DO_BOT)[number];

export interface ComandoDoBot {
  comando: NomeDeComando;
  texto: string;
  todos: boolean;
}

export const MAX_TEXTO_DO_COMANDO = 1000;

const PODEM_SER_PUBLICOS = new Set<NomeDeComando>([
  'oraculo',
  'item',
  'habilidade',
  'efeito',
  'lista',
]);
const SO_DE_QUEM_PEDE = /^(memoria|esquecer)$/;

const simples = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

export const pedeMemoria = (texto: string) => SO_DE_QUEM_PEDE.test(simples(texto));

export function podeSerPublico({ comando, texto }: Pick<ComandoDoBot, 'comando' | 'texto'>) {
  return PODEM_SER_PUBLICOS.has(comando) && !(comando === 'oraculo' && pedeMemoria(texto));
}

export function lerComandoDoBot(escrito: string): ComandoDoBot | null {
  const partes = /^\/(\S+)([\s\S]*)$/.exec(escrito.trim());
  const comando = COMANDOS_DO_BOT.find((c) => c === simples(partes?.[1] ?? ''));
  if (!partes || !comando) return null;
  if (comando === 'ia') return { comando, texto: '', todos: false };
  let texto = (partes[2] ?? '').trim();
  if (comando === 'oraculo') texto = texto.replace(/^perguntar(\s+|$)/i, '');
  const semPrefixo = texto.replace(/^todos(\s+|$)/i, '');
  if (semPrefixo === texto || !podeSerPublico({ comando, texto: semPrefixo })) {
    return { comando, texto, todos: false };
  }
  return { comando, texto: semPrefixo, todos: true };
}

export const AJUDA_DOS_COMANDOS_DO_BOT = [
  '**Comandos do bot, com ele na mesa**',
  '**/oraculo Como funciona a aura?** pergunta ao Oráculo, com a sua chave de IA.',
  '**/oraculo memoria** mostra o que ele lembra, e **/oraculo esquecer** apaga.',
  '**/item**, **/habilidade** ou **/efeito** com o nome mostram os detalhes.',
  '**/lista itens 2** abre o catálogo na página 2.',
  '**/ficha atributos** mostra a ficha da planilha.',
  '**/ia** mostra as suas chaves de IA.',
  'Só você vê a resposta. Para mostrar à mesa, escreva **todos** depois do comando: **/oraculo todos Quem fundou a guilda?**',
].join('\n');
