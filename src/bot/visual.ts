import { EmbedBuilder } from 'discord.js';
import type { FaixaD20 } from '../core/classificacao.ts';
import type { RolagemD20 } from '../core/dados.ts';

export const COR = {
  principal: 0x8b5cf6,
  sucesso: 0x22c55e,
  falha: 0xef4444,
  aviso: 0xf59e0b,
  neutro: 0x64748b,
} as const;

/** Limites de texto do Discord para embeds. */
export const LIMITE = { titulo: 256, descricao: 4096, campo: 1024, nomeCampo: 256 } as const;

export function cortar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 1)}…`;
}

/** Escapa markdown para que nomes e textos de jogadores não quebrem a formatação. */
export function seguro(texto: string): string {
  return texto.replace(/([\\*_`~|>#[\]()-])/g, '\\$1');
}

export function sinal(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function embed(titulo: string, cor: number = COR.principal): EmbedBuilder {
  return new EmbedBuilder().setTitle(cortar(titulo, LIMITE.titulo)).setColor(cor);
}

/** "[**14**, ~~6~~] (vantagem)": mostra o dado usado e o descartado na vantagem ou desvantagem. */
export function dadosD20(r: RolagemD20): string {
  if (r.dados.length === 1) return `**${r.natural}**`;
  let usado = false;
  const partes = r.dados.map((d) => {
    if (!usado && d === r.natural) {
      usado = true;
      return `**${d}**`;
    }
    return `~~${d}~~`;
  });
  return `[${partes.join(', ')}] (${r.modo})`;
}

export function linhaFaixa(f: FaixaD20): string {
  return `**${f.nome}.** ${f.descricao}`;
}

/** Junta linhas em blocos que cabem em campos de embed. */
export function paginarLinhas(linhas: readonly string[], max: number = LIMITE.campo): string[] {
  const blocos: string[] = [];
  let atual = '';
  for (const l of linhas) {
    const linha = cortar(l, max);
    if (atual && atual.length + linha.length + 1 > max) {
      blocos.push(atual);
      atual = '';
    }
    atual = atual ? `${atual}\n${linha}` : linha;
  }
  if (atual) blocos.push(atual);
  return blocos;
}

export function caberNaMensagem(blocos: readonly string[], max: number): string[] {
  const cabem: string[] = [];
  let usado = 0;
  for (const b of blocos) {
    if (usado + b.length > max) break;
    cabem.push(b);
    usado += b.length;
  }
  return cabem;
}
