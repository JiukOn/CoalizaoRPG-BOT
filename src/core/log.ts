export type NivelLog = 'debug' | 'info' | 'warn' | 'error';

const ORDEM: Record<NivelLog, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface Log {
  debug(msg: string, dados?: Record<string, unknown>): void;
  info(msg: string, dados?: Record<string, unknown>): void;
  warn(msg: string, dados?: Record<string, unknown>): void;
  error(msg: string, dados?: Record<string, unknown>): void;
}

/** Campos que nunca podem aparecer no log, mesmo se alguém passar por engano. */
const SENSIVEIS = /token|chave|key|secret|senha|password|authorization/i;

function limpar(dados: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dados)) {
    if (SENSIVEIS.test(k)) r[k] = '[oculto]';
    else if (v instanceof Error) r[k] = { nome: v.name, mensagem: v.message, pilha: v.stack };
    else r[k] = v;
  }
  return r;
}

/** Log em uma linha JSON por evento (fácil de ler no journalctl da VM). */
export function criarLog(nivel: NivelLog, saida: (linha: string) => void = console.log): Log {
  const escrever = (n: NivelLog) => (msg: string, dados?: Record<string, unknown>) => {
    if (ORDEM[n] < ORDEM[nivel]) return;
    saida(JSON.stringify({ t: new Date().toISOString(), n, msg, ...(dados ? limpar(dados) : {}) }));
  };
  return {
    debug: escrever('debug'),
    info: escrever('info'),
    warn: escrever('warn'),
    error: escrever('error'),
  };
}
