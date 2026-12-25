import { ATRIBUTOS, NOME_ATRIBUTO, PONTOS_POR_NIVEL, type Atributo } from './atributos.ts';
import { resolverEspecie, type Catalogo } from './catalogo.ts';
import { chaveBusca } from './text.ts';

/** Máximo de pontos que um atributo pode receber na criação. */
export const MAXIMO_POR_ATRIBUTO = 5;
export const PONTOS_INICIAIS = PONTOS_POR_NIVEL[1];

export interface PedidoCriacao {
  nome: string;
  idade: number;
  especie: string;
  classe: string;
  personalidade: string;
  aura: string;
  efeito?: string | undefined;
  historia: string;
  atributos: Record<Atributo, number>;
  /** Nome da aba; se faltar, usa o primeiro nome. */
  aba?: string | undefined;
}

/** Ficha nova já conferida e com os nomes oficiais do catálogo. */
export interface FichaNova {
  aba: string;
  nome: string;
  idade: number;
  especie: string;
  classe: string;
  personalidade: string;
  /** Aura sem o prefixo "Aura do/da", como a planilha usa. */
  aura: string;
  efeito: string | null;
  historia: [string, string];
  atributos: Record<Atributo, number>;
}

const PROIBIDOS_ABA = /[[\]*?/\\:'"]/g;

/** Nome de aba seguro: sem caracteres que o Sheets recusa ou que atrapalham intervalos A1. */
export function nomeDeAba(texto: string): string {
  return texto.replace(PROIBIDOS_ABA, '').replace(/\s+/g, ' ').trim().slice(0, 50);
}

/** Divide a história em duas linhas: a primeira frase e o resto. */
export function dividirHistoria(texto: string): [string, string] {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  const m = /^(.+?[.!?])\s+(.+)$/.exec(limpo);
  return m?.[1] && m[2] ? [m[1], m[2]] : [limpo, ''];
}

/** Confere um pedido de ficha nova. Devolve a ficha normalizada ou a lista de problemas. */
export function validarCriacao(
  pedido: PedidoCriacao,
  catalogo: Catalogo,
): { ok: true; ficha: FichaNova } | { ok: false; erros: string[] } {
  const erros: string[] = [];
  const nome = pedido.nome.replace(/\s+/g, ' ').trim();
  if (nome.length < 2 || nome.length > 80)
    erros.push('O nome precisa ter entre 2 e 80 caracteres.');

  const aba = nomeDeAba(pedido.aba ?? nome.split(' ')[0] ?? '');
  if (aba.length < 2) erros.push('O nome da aba precisa de pelo menos 2 letras ou números.');

  if (chaveBusca(aba).startsWith('guilda')) {
    erros.push(
      'O nome da aba não pode começar com "Guilda", que é reservado para as guildas. Escolha outro no campo aba.',
    );
  }

  if (!Number.isInteger(pedido.idade) || pedido.idade < 1 || pedido.idade > 100_000) {
    erros.push('A idade precisa ser um número inteiro entre 1 e 100000.');
  }

  const especie = resolverEspecie(catalogo, pedido.especie);
  if (!especie)
    erros.push(
      `A espécie "${pedido.especie}" não existe. Para um híbrido, junte duas espécies com barra.`,
    );

  const classe = catalogo.classesIniciais.exato(pedido.classe)?.classe;
  if (!classe) erros.push(`A classe "${pedido.classe}" não existe. Veja as opções em /lista.`);

  const personalidade = catalogo.personalidades.exato(pedido.personalidade)?.nome;
  if (!personalidade) erros.push(`A personalidade "${pedido.personalidade}" não existe.`);

  const aura = catalogo.auras.exato(pedido.aura)?.nome;
  if (!aura) erros.push(`A aura "${pedido.aura}" não existe.`);

  let efeito: string | null = null;
  if (pedido.efeito !== undefined && pedido.efeito.trim() !== '') {
    efeito = catalogo.efeitosIniciais.exato(pedido.efeito)?.nome ?? null;
    if (!efeito) erros.push(`O efeito "${pedido.efeito}" não existe.`);
  }

  const historia = pedido.historia.replace(/\s+/g, ' ').trim();
  if (historia.length < 10 || historia.length > 400) {
    erros.push('A história precisa ter entre 10 e 400 caracteres.');
  }

  let total = 0;
  for (const a of ATRIBUTOS) {
    const v = pedido.atributos[a];
    if (!Number.isInteger(v) || v < 0 || v > MAXIMO_POR_ATRIBUTO) {
      erros.push(`${NOME_ATRIBUTO[a]} (${a}) precisa ficar entre 0 e ${MAXIMO_POR_ATRIBUTO}.`);
    }
    total += v;
  }
  if (total !== PONTOS_INICIAIS) {
    erros.push(
      `Distribua exatamente ${PONTOS_INICIAIS} pontos nos atributos (você usou ${total}).`,
    );
  }

  if (erros.length > 0 || !especie || !classe || !personalidade || !aura) {
    return { ok: false, erros };
  }
  return {
    ok: true,
    ficha: {
      aba,
      nome,
      idade: pedido.idade,
      especie,
      classe,
      personalidade,
      aura: aura.replace(/^aura (?:do|da|de|dos|das) /i, ''),
      efeito,
      historia: dividirHistoria(historia),
      atributos: { ...pedido.atributos },
    },
  };
}
