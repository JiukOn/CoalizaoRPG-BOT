import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { z } from 'zod';

const CIFRA = 'aes-256-gcm';
const TAMANHO_IV = 12;
const TAMANHO_SELO = 16;
const PREFIXO = 'mesa1.';
const AVISO = /aviso1\.([\w-]+)/;
const DISCORD = 'https://discord.com/api/v10';
const TEMPO_MS = 10_000;

const pareamentoSchema = z.object({
  mesa: z.string().regex(/^[\w-]{8,40}$/),
  nome: z.string().min(1).max(40),
  webhookId: z.string().regex(/^\d{5,25}$/),
  webhookToken: z.string().regex(/^[\w-]{20,120}$/),
  mensagemId: z.string().regex(/^\d{5,25}$/),
  chave: z.string().regex(/^[\w-]{43}$/),
});

const avisoSchema = z.object({ endereco: z.string().max(300).nullable() });

export type Pareamento = z.infer<typeof pareamentoSchema>;
export type LadoDaLigacao = 'bot' | 'vtt';
export type Buscar = typeof fetch;

export const novaChave = () => randomBytes(32).toString('base64url');
export const novoDesafio = () => randomBytes(24).toString('base64url');

export function escreverCodigo(pareamento: Pareamento): string {
  return PREFIXO + Buffer.from(JSON.stringify(pareamento)).toString('base64url');
}

export function lerCodigo(texto: string): Pareamento | null {
  const codigo = texto.trim();
  if (!codigo.startsWith(PREFIXO)) return null;
  try {
    const dados: unknown = JSON.parse(
      Buffer.from(codigo.slice(PREFIXO.length), 'base64url').toString('utf8'),
    );
    return pareamentoSchema.safeParse(dados).data ?? null;
  } catch {
    return null;
  }
}

export function lerPareamento(dados: unknown): Pareamento | null {
  return pareamentoSchema.safeParse(dados).data ?? null;
}

export function provar(chave: string, lado: LadoDaLigacao, ...partes: string[]): string {
  return createHmac('sha256', Buffer.from(chave, 'base64url'))
    .update([lado, ...partes].join('\n'))
    .digest('base64url');
}

export function provaConfere(esperada: string, recebida: string): boolean {
  const a = Buffer.from(esperada);
  const b = Buffer.from(recebida);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cifrarAviso(
  { chave, mesa }: Pick<Pareamento, 'chave' | 'mesa'>,
  endereco: string | null,
): string {
  const iv = randomBytes(TAMANHO_IV);
  const cifra = createCipheriv(CIFRA, Buffer.from(chave, 'base64url'), iv);
  cifra.setAAD(Buffer.from(mesa));
  const corpo = Buffer.concat([cifra.update(JSON.stringify({ endereco }), 'utf8'), cifra.final()]);
  return `aviso1.${Buffer.concat([iv, cifra.getAuthTag(), corpo]).toString('base64url')}`;
}

export function decifrarAviso(
  { chave, mesa }: Pick<Pareamento, 'chave' | 'mesa'>,
  texto: string,
): { endereco: string | null } | null {
  const dados = Buffer.from(AVISO.exec(texto)?.[1] ?? '', 'base64url');
  if (dados.length <= TAMANHO_IV + TAMANHO_SELO) return null;
  try {
    const cifra = createDecipheriv(
      CIFRA,
      Buffer.from(chave, 'base64url'),
      dados.subarray(0, TAMANHO_IV),
      { authTagLength: TAMANHO_SELO },
    );
    cifra.setAAD(Buffer.from(mesa));
    cifra.setAuthTag(dados.subarray(TAMANHO_IV, TAMANHO_IV + TAMANHO_SELO));
    const corpo = Buffer.concat([
      cifra.update(dados.subarray(TAMANHO_IV + TAMANHO_SELO)),
      cifra.final(),
    ]);
    return avisoSchema.parse(JSON.parse(corpo.toString('utf8')));
  } catch {
    return null;
  }
}

export function textoDoAviso(nome: string, aviso: string): string {
  return `🔗 Ligação da mesa **${nome.replace(/([\\*_`~|>#[\]()-])/g, '\\$1')}** com o VTT. Não apague esta mensagem: é por ela que o bot encontra a mesa.\n||${aviso}||`;
}

export class AvisoPerdido extends Error {
  constructor() {
    super('O aviso desta mesa foi apagado no Discord.');
    this.name = 'AvisoPerdido';
  }
}

export class DiscordOcupado extends Error {
  readonly esperaMs: number;
  constructor(esperaMs: number) {
    super('O Discord pediu para esperar.');
    this.name = 'DiscordOcupado';
    this.esperaMs = esperaMs;
  }
}

type Webhook = Pick<Pareamento, 'webhookId' | 'webhookToken'>;

async function chamar(
  { webhookId, webhookToken }: Webhook,
  caminho: string,
  opcoes: { method: string; corpo?: object },
  buscar: Buscar,
): Promise<Response> {
  const resposta = await buscar(`${DISCORD}/webhooks/${webhookId}/${webhookToken}${caminho}`, {
    method: opcoes.method,
    signal: AbortSignal.timeout(TEMPO_MS),
    ...(opcoes.corpo
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ allowed_mentions: { parse: [] }, ...opcoes.corpo }),
        }
      : {}),
  });
  if ([401, 404].includes(resposta.status)) throw new AvisoPerdido();
  if (resposta.status === 429) {
    const segundos = Number(resposta.headers.get('retry-after'));
    throw new DiscordOcupado(Math.max(1, segundos || 5) * 1000);
  }
  if (!resposta.ok) throw new Error(`O Discord respondeu ${resposta.status}.`);
  return resposta;
}

export async function publicarAviso(
  pareamento: Pareamento,
  endereco: string | null,
  buscar: Buscar = fetch,
): Promise<void> {
  await chamar(
    pareamento,
    `/messages/${pareamento.mensagemId}`,
    {
      method: 'PATCH',
      corpo: { content: textoDoAviso(pareamento.nome, cifrarAviso(pareamento, endereco)) },
    },
    buscar,
  );
}

export async function buscarAviso(
  pareamento: Pareamento,
  buscar: Buscar = fetch,
): Promise<string | null> {
  const resposta = await chamar(
    pareamento,
    `/messages/${pareamento.mensagemId}`,
    { method: 'GET' },
    buscar,
  );
  const { content } = z.object({ content: z.string() }).parse(await resposta.json());
  return decifrarAviso(pareamento, content)?.endereco ?? null;
}

export async function publicarNoCanal(
  webhook: Webhook,
  content: string,
  buscar: Buscar = fetch,
): Promise<void> {
  await chamar(webhook, '', { method: 'POST', corpo: { content } }, buscar);
}

export async function escreverNoCanal(
  webhook: Webhook,
  corpo: object,
  buscar: Buscar = fetch,
): Promise<string> {
  const resposta = await chamar(webhook, '?wait=true', { method: 'POST', corpo }, buscar);
  return z.object({ id: z.string() }).parse(await resposta.json()).id;
}

export async function trocarNoCanal(
  webhook: Webhook,
  mensagemId: string,
  corpo: object,
  buscar: Buscar = fetch,
): Promise<void> {
  await chamar(webhook, `/messages/${mensagemId}`, { method: 'PATCH', corpo }, buscar);
}

export async function apagarDoCanal(
  webhook: Webhook,
  mensagemId: string,
  buscar: Buscar = fetch,
): Promise<void> {
  await chamar(webhook, `/messages/${mensagemId}`, { method: 'DELETE' }, buscar);
}
