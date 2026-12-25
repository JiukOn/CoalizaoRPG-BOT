import { erroDeRede, erroPorStatus } from './tipos.ts';

/** Teto de uma chamada sozinha. O seletor usa um tempo menor por tentativa. */
export const TEMPO_LIMITE_MS = 90_000;

interface InicioPedido {
  method?: 'GET' | 'POST';
  headers: Record<string, string>;
  corpo?: unknown;
  sinal?: AbortSignal | undefined;
}

async function chamar(url: string, init: InicioPedido, buscar: typeof fetch): Promise<Response> {
  let res: Response;
  try {
    res = await buscar(url, {
      method: init.method ?? 'POST',
      headers: { 'content-type': 'application/json', ...init.headers },
      ...(init.corpo === undefined ? {} : { body: JSON.stringify(init.corpo) }),
      signal: init.sinal
        ? AbortSignal.any([init.sinal, AbortSignal.timeout(TEMPO_LIMITE_MS)])
        : AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
  } catch (erro) {
    throw erroDeRede(erro);
  }
  if (!res.ok) {
    let detalhe: string | undefined;
    try {
      const corpo = (await res.json()) as { error?: { message?: unknown } };
      if (typeof corpo.error?.message === 'string') detalhe = corpo.error.message.slice(0, 200);
    } catch {
      // corpo sem JSON
    }
    throw erroPorStatus(res.status, detalhe);
  }
  return res;
}

/**
 * POST/GET JSON com tempo limite e erros classificados.
 * Nunca coloca a resposta de erro inteira na mensagem (pode ecoar dados do pedido).
 */
export async function pedirJson<T>(
  url: string,
  init: InicioPedido,
  buscar: typeof fetch = fetch,
): Promise<T> {
  const res = await chamar(url, init, buscar);
  try {
    return (await res.json()) as T;
  } catch (erro) {
    throw erroDeRede(erro);
  }
}

interface EventoComErro {
  error?: { code?: unknown; message?: unknown };
}

function lerEvento(linha: string): unknown {
  if (!linha.startsWith('data:')) return null;
  const dados = linha.slice(5).trim();
  if (!dados || dados === '[DONE]') return null;
  const evento = JSON.parse(dados) as EventoComErro;
  if (evento.error) {
    const { code, message } = evento.error;
    throw erroPorStatus(
      typeof code === 'number' ? code : 500,
      typeof message === 'string' ? message.slice(0, 200) : undefined,
    );
  }
  return evento;
}

export async function pedirEventos(
  url: string,
  init: InicioPedido,
  aoEvento: (evento: unknown) => void,
  buscar: typeof fetch = fetch,
): Promise<void> {
  const res = await chamar(url, init, buscar);
  if (!res.body) throw erroPorStatus(500);
  const leitor = new TextDecoder();
  let resto = '';
  const tratar = (linha: string) => {
    const evento = lerEvento(linha);
    if (evento) aoEvento(evento);
  };
  try {
    for await (const parte of res.body) {
      const linhas = (resto + leitor.decode(parte as Uint8Array, { stream: true })).split(/\r?\n/);
      resto = linhas.pop() ?? '';
      linhas.forEach(tratar);
    }
    tratar(resto + leitor.decode());
  } catch (erro) {
    throw erroDeRede(erro);
  }
}
