import { ATRIBUTOS, NOME_ATRIBUTO, bonusDe, valorFinal, type Atributo } from '../core/atributos.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';

export interface Avaliacao {
  situacao: 'atende' | 'falta' | 'conferir';
  faltas: string[];
  conferir: string[];
}

const SIGLAS = ATRIBUTOS.join('|');
const palavras = (texto: string) =>
  chaveBusca(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function posses(ficha: Ficha): string {
  return ` ${[
    ficha.classe,
    ficha.especie,
    ficha.legado,
    ...ficha.habilidades,
    ...Object.values(ficha.equipamento).map((e) => e?.nome),
    ...ficha.inventario.map((i) => i.nome),
  ]
    .filter(Boolean)
    .map((x) => palavras(x ?? ''))
    .join(' | ')} `;
}

export function possui(ficha: Ficha, nome: string): boolean {
  const alvo = palavras(nome);
  return alvo.length > 2 && posses(ficha).includes(` ${alvo} `);
}

export function avaliarRequisitos(requisitos: string, ficha: Ficha): Avaliacao {
  const faltas: string[] = [];
  const conferir: string[] = [];
  const valor = (sigla: string) => ficha.atributos[sigla as Atributo].final;
  const maximo = (sigla: string, limite: number) => {
    if (valor(sigla) >= limite)
      faltas.push(`${sigla} precisa ficar abaixo de ${limite} (tem ${valor(sigla)})`);
  };
  const minimo = (sigla: string, pedido: number) => {
    if (valor(sigla) < pedido)
      faltas.push(
        `${pedido - valor(sigla) === 1 ? 'falta' : 'faltam'} ${pedido - valor(sigla)} de ${sigla} (tem ${valor(sigla)} de ${pedido})`,
      );
  };
  const resto = requisitos
    .replace(
      new RegExp(`\\b(${SIGLAS})\\s*(?:<|menor(?: do)? que)\\s*(\\d+)`, 'g'),
      (_, s: string, n: string) => (maximo(s, Number(n)), '|'),
    )
    .replace(
      new RegExp(`\\b(${SIGLAS})\\s*(\\d+)(?:\\s*ou mais)?`, 'g'),
      (_, s: string, n: string) => (minimo(s, Number(n)), '|'),
    )
    .replace(
      new RegExp(`\\b(\\d+)\\s*(${SIGLAS})\\b`, 'g'),
      (_, n: string, s: string) => (minimo(s, Number(n)), '|'),
    );
  const condicoes = / ou /.test(resto) ? resto.split('|') : resto.split(/\||,|\se\s/);
  for (const parte of condicoes) {
    const condicao = parte
      .replace(/^[\s,.]*(?:e\s+)?|[\s,.]+$|\s+e\s*$/g, '')
      .replace(/^(?:um|uma|habilidade)\s+/i, '')
      .trim();
    if (condicao.length > 2 && !possui(ficha, condicao)) conferir.push(condicao);
  }
  return {
    situacao: faltas.length ? 'falta' : conferir.length ? 'conferir' : 'atende',
    faltas,
    conferir,
  };
}

export function situacaoNaFicha(requisitos: string | null | undefined, ficha: Ficha): string {
  if (!requisitos) return '';
  const a = avaliarRequisitos(requisitos, ficha);
  const conferir = a.conferir.length
    ? `não consta na ficha, confirmar: ${a.conferir.join(', ')}`
    : '';
  if (a.situacao === 'atende') return 'cumpre os requisitos';
  return [...a.faltas, conferir].filter(Boolean).join('; ');
}

export function pontosAteProximoBonus(ficha: Ficha, atributo: Atributo): number | null {
  const linha = ficha.atributos[atributo];
  const atual = bonusDe(valorFinal(linha));
  for (let k = 1; k <= 30; k++) {
    if (bonusDe(valorFinal({ ...linha, base: linha.base + k })) > atual) return k;
  }
  return null;
}

export function calculosDaFicha(ficha: Ficha): string {
  const proximos = ATRIBUTOS.flatMap((a) => {
    const k = pontosAteProximoBonus(ficha, a);
    return k === null ? [] : [`${a} ${k}`];
  });
  const base = ATRIBUTOS.reduce((n, a) => n + ficha.atributos[a].base, 0);
  const multiplos = ATRIBUTOS.filter((a) => ficha.atributos[a].multiplo !== 1).map(
    (a) => `${NOME_ATRIBUTO[a]} ×${ficha.atributos[a].multiplo}`,
  );
  return [
    `Pontos de base que faltam para o próximo +1 de bônus: ${proximos.join(', ')}`,
    `Soma dos atributos base: ${base}`,
    ...(multiplos.length ? [`Múltiplos da classe: ${multiplos.join(', ')}`] : []),
  ].join('\n');
}
