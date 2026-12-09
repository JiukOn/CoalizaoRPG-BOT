import { erroDeRede, erroPorStatus } from './tipos.ts';

/** Teto de uma chamada sozinha. O seletor usa um tempo menor por tentativa. */
export const TEMPO_LIMITE_MS = 90_000;

/**
 * POST/GET JSON com tempo limite e erros classificados.
 * Nunca coloca a resposta de erro inteira na mensagem (pode ecoar dados do pedido).
 */
export async function pedirJson<T>(
  url: string,
  init: {
    method?: 'GET' | 'POST';
    headers: Record<string, string>;
    corpo?: unknown;
    sinal?: AbortSignal | undefined;
  },
  buscar: typeof fetch = fetch,
): Promise<T> {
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
  try {
    return (await res.json()) as T;
  } catch (erro) {
    throw erroDeRede(erro);
  }
}
