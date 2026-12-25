import type { Log } from '../core/log.ts';

const DISCORD = 'https://discord.com/api/v10/gateway';

export async function esperarDiscord(
  log: Log,
  buscar: typeof fetch = fetch,
  esperar: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<void> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      const res = await buscar(DISCORD, { signal: AbortSignal.timeout(10_000) });
      await res.body?.cancel();
      if (res.status < 500) return;
      log.warn('Discord indisponível, vou tentar de novo', { status: res.status });
    } catch (erro) {
      log.warn('sem conexão com o Discord, vou tentar de novo', { erro });
    }
    await esperar(Math.min(60_000, 5_000 * 2 ** Math.min(tentativa, 4)));
  }
}
