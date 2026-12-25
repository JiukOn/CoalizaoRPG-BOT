import { randomInt } from 'node:crypto';

/** Gera um inteiro entre `min` e `max`, inclusive. Injetável para os testes serem determinísticos. */
export type Rng = (min: number, max: number) => number;

export const rngPadrao: Rng = (min, max) => randomInt(min, max + 1);

export const LIMITE_DADOS = 100;
export const LIMITE_FACES = 1000;
export const LIMITE_MODIFICADOR = 1000;

export interface Rolagem {
  /** Expressão normalizada, ex.: "2d6+3". */
  expressao: string;
  quantidade: number;
  faces: number;
  modificador: number;
  valores: number[];
  total: number;
}

export interface Expressao {
  quantidade: number;
  faces: number;
  modificador: number;
}

const PADRAO = /^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i;

/**
 * Lê uma expressão de dados como "d20", "3d6", "2d8+3" ou "1d4 - 1".
 * Devolve `null` se o texto não for uma expressão válida ou passar dos limites.
 */
export function lerExpressao(texto: string): Expressao | null {
  const m = PADRAO.exec(texto.trim().replace(/\s+/g, ''));
  if (!m) return null;
  const [, qtd, faces, sinal, mod] = m;
  const quantidade = qtd ? Number(qtd) : 1;
  const nFaces = Number(faces);
  const modificador = mod ? Number(mod) * (sinal === '-' ? -1 : 1) : 0;
  if (quantidade < 1 || quantidade > LIMITE_DADOS) return null;
  if (nFaces < 2 || nFaces > LIMITE_FACES) return null;
  if (Math.abs(modificador) > LIMITE_MODIFICADOR) return null;
  return { quantidade, faces: nFaces, modificador };
}

export function formatarExpressao({ quantidade, faces, modificador }: Expressao): string {
  const mod = modificador === 0 ? '' : modificador > 0 ? `+${modificador}` : `${modificador}`;
  return `${quantidade}d${faces}${mod}`;
}

export function rolar(expr: Expressao, rng: Rng = rngPadrao): Rolagem {
  const valores = Array.from({ length: expr.quantidade }, () => rng(1, expr.faces));
  const total = valores.reduce((a, b) => a + b, 0) + expr.modificador;
  return { ...expr, expressao: formatarExpressao(expr), valores, total };
}

export interface GrupoDados {
  sinal: 1 | -1;
  quantidade: number;
  faces: number;
}

export interface SomaDados {
  grupos: GrupoDados[];
  modificador: number;
}

export interface RolagemSoma {
  expressao: string;
  grupos: (GrupoDados & { valores: number[] })[];
  modificador: number;
  total: number;
}

const LIMITE_GRUPOS = 10;

export function lerSoma(texto: string): SomaDados | null {
  const limpo = texto.replace(/\s+/g, '').toLowerCase();
  if (!/^[+-]?(?:\d*d\d+|\d+)(?:[+-](?:\d*d\d+|\d+))*$/.test(limpo)) return null;
  const soma: SomaDados = { grupos: [], modificador: 0 };
  for (const [parte] of limpo.matchAll(/[+-]?[^+-]+/g)) {
    const sinal = parte.startsWith('-') ? -1 : 1;
    const termo = parte.replace(/^[+-]/, '');
    if (!termo.includes('d')) {
      soma.modificador += sinal * Number(termo);
      continue;
    }
    const expr = lerExpressao(termo);
    if (!expr) return null;
    soma.grupos.push({ sinal, quantidade: expr.quantidade, faces: expr.faces });
  }
  const dados = soma.grupos.reduce((n, g) => n + g.quantidade, 0);
  if (soma.grupos.length === 0 || soma.grupos.length > LIMITE_GRUPOS) return null;
  if (dados > LIMITE_DADOS || Math.abs(soma.modificador) > LIMITE_MODIFICADOR) return null;
  return soma;
}

export function rolarSoma(soma: SomaDados, rng: Rng = rngPadrao): RolagemSoma {
  const grupos = soma.grupos.map((g) => ({
    ...g,
    valores: Array.from({ length: g.quantidade }, () => rng(1, g.faces)),
  }));
  const dados = grupos.reduce((n, g) => n + g.sinal * g.valores.reduce((a, b) => a + b, 0), 0);
  const { modificador } = soma;
  const texto = grupos.map((g) => `${g.sinal < 0 ? '-' : '+'}${g.quantidade}d${g.faces}`).join('');
  const mod = modificador === 0 ? '' : modificador > 0 ? `+${modificador}` : `${modificador}`;
  return {
    expressao: `${texto.replace(/^\+/, '')}${mod}`,
    grupos,
    modificador,
    total: dados + modificador,
  };
}

export type Modo = 'normal' | 'vantagem' | 'desvantagem';

export interface RolagemD20 {
  modo: Modo;
  /** Todos os dados rolados (1 no modo normal, 2 com vantagem/desvantagem). */
  dados: number[];
  /** O dado que vale: o maior com vantagem, o menor com desvantagem. */
  natural: number;
}

/** Rola 1d20, ou 2d20 ficando com o maior (vantagem) ou o menor (desvantagem). */
export function rolarD20(modo: Modo = 'normal', rng: Rng = rngPadrao): RolagemD20 {
  const dados = modo === 'normal' ? [rng(1, 20)] : [rng(1, 20), rng(1, 20)];
  const natural = modo === 'desvantagem' ? Math.min(...dados) : Math.max(...dados);
  return { modo, dados, natural };
}
