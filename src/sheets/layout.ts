import type { Atributo } from '../core/atributos.ts';

/**
 * Mapa do layout das abas de personagem, conferido com a aba "Base" em 2026-12-09.
 *
 * Cada aba tem um bloco principal (linhas 1–33) e, nas abas mais novas, até cinco blocos
 * extras de 34 linhas (35, 69, 103, 137, 171) com um layout levemente diferente.
 * As posições são relativas ao topo do bloco (linha 0 = linha "Nome").
 *
 * Se a planilha mudar de novo, só este arquivo precisa ser atualizado.
 */

export const ALTURA_BLOCO = 34;
export const BLOCOS_EXTRAS = 5;
/** Intervalo lido de cada aba: bloco principal + blocos extras, colunas A a N. */
export const INTERVALO_ABA = `A1:N${ALTURA_BLOCO * (BLOCOS_EXTRAS + 1)}`;

export const ABA_MODELO = 'Base';
export const PREFIXO_ABA_GUILDA = 'Guilda';

/** Quem pode alterar o campo pelo bot. */
export type Permissao = 'jogador' | 'mestre' | 'ninguem';

export type TipoCampo = 'texto' | 'inteiro' | 'xp' | 'data';

export interface PosicaoCampo {
  /** Célula do rótulo, usada para conferir se o layout não mudou. */
  rotulo: { coluna: string; linha: number; texto: string };
  valor: { coluna: string; linha: number };
  tipo: TipoCampo;
  permissao: Permissao;
}

function campo(
  colRotulo: string,
  linha: number,
  rotulo: string,
  colValor: string,
  tipo: TipoCampo,
  permissao: Permissao,
): PosicaoCampo {
  return {
    rotulo: { coluna: colRotulo, linha, texto: rotulo },
    valor: { coluna: colValor, linha },
    tipo,
    permissao,
  };
}

/** Campos simples do bloco principal. */
export const CAMPOS_PRINCIPAL = {
  nome: campo('A', 0, 'Nome', 'B', 'texto', 'ninguem'),
  apelido: campo('G', 0, 'Apelido:', 'H', 'texto', 'jogador'),
  idade: campo('A', 2, 'Idade', 'B', 'inteiro', 'mestre'),
  nivel: campo('D', 2, 'Nível', 'E', 'inteiro', 'mestre'),
  altura: campo('G', 2, 'Altura:', 'H', 'texto', 'jogador'),
  especie: campo('A', 3, 'Espécie', 'B', 'texto', 'mestre'),
  xp: campo('D', 3, 'XP', 'E', 'xp', 'mestre'),
  personalidade: campo('A', 4, 'Personalidade', 'B', 'texto', 'mestre'),
  dinheiro: campo('D', 4, 'Dinheiro', 'E', 'inteiro', 'mestre'),
  aniversario: campo('G', 4, 'Aniversário:', 'H', 'data', 'jogador'),
  fraseDeEfeito: campo('A', 6, 'Frase de Efeito', 'B', 'texto', 'jogador'),
  aura: campo('A', 8, 'Aura', 'B', 'texto', 'mestre'),
  guilda: campo('D', 8, 'Guilda', 'E', 'texto', 'mestre'),
  historia1: campo('A', 10, 'História', 'B', 'texto', 'jogador'),
  historia2: campo('A', 11, 'do Personagem', 'B', 'texto', 'jogador'),
  tendencias: campo('A', 13, 'Tendencias', 'B', 'texto', 'mestre'),
  efeito: campo('A', 14, 'Efeito', 'B', 'texto', 'mestre'),
  observacao: campo('A', 15, 'Observação', 'B', 'texto', 'mestre'),
  classe: campo('A', 16, 'Classe', 'B', 'texto', 'mestre'),
} as const satisfies Record<string, PosicaoCampo>;

export type CampoPrincipal = keyof typeof CAMPOS_PRINCIPAL;

/** Campos dos blocos extras: sem apelido/altura/aniversário/efeito e com Observação uma linha acima. */
export const CAMPOS_EXTRA = {
  nome: CAMPOS_PRINCIPAL.nome,
  idade: CAMPOS_PRINCIPAL.idade,
  nivel: CAMPOS_PRINCIPAL.nivel,
  especie: CAMPOS_PRINCIPAL.especie,
  xp: CAMPOS_PRINCIPAL.xp,
  personalidade: CAMPOS_PRINCIPAL.personalidade,
  dinheiro: CAMPOS_PRINCIPAL.dinheiro,
  fraseDeEfeito: CAMPOS_PRINCIPAL.fraseDeEfeito,
  aura: CAMPOS_PRINCIPAL.aura,
  guilda: CAMPOS_PRINCIPAL.guilda,
  historia1: CAMPOS_PRINCIPAL.historia1,
  historia2: CAMPOS_PRINCIPAL.historia2,
  tendencias: CAMPOS_PRINCIPAL.tendencias,
  observacao: campo('A', 14, 'Observação', 'B', 'texto', 'mestre'),
  classe: CAMPOS_PRINCIPAL.classe,
} as const satisfies Partial<Record<CampoPrincipal, PosicaoCampo>>;

export const SLOTS_EQUIPAMENTO = [
  'cabeca',
  'rosto',
  'pescoco',
  'corpo',
  'maoDireita',
  'maoEsquerda',
  'acessorioMaos',
  'perna',
  'pe',
] as const;

export type SlotEquipamento = (typeof SLOTS_EQUIPAMENTO)[number];

export const NOME_SLOT: Record<SlotEquipamento, string> = {
  cabeca: 'Cabeça',
  rosto: 'Rosto',
  pescoco: 'Pescoço',
  corpo: 'Corpo',
  maoDireita: 'Mão Direita',
  maoEsquerda: 'Mão Esquerda',
  acessorioMaos: 'Acessórios das Mãos',
  perna: 'Perna',
  pe: 'Pé',
};

/** Rótulo (coluna J) e linha de cada slot; nome, atributo e característica ficam em K, L e M. */
export const EQUIPAMENTO_PRINCIPAL: Record<SlotEquipamento, { linha: number; rotulo: string }> = {
  cabeca: { linha: 2, rotulo: 'Cabeça' },
  rosto: { linha: 3, rotulo: 'Rosto' },
  pescoco: { linha: 5, rotulo: 'Pescoço' },
  corpo: { linha: 6, rotulo: 'Corpo' },
  maoDireita: { linha: 9, rotulo: 'Mão Direita' },
  maoEsquerda: { linha: 10, rotulo: 'Mão Esquerda' },
  acessorioMaos: { linha: 11, rotulo: 'Acessórios das Mãos' },
  perna: { linha: 13, rotulo: 'Perna' },
  pe: { linha: 14, rotulo: 'Pé' },
};

export const EQUIPAMENTO_EXTRA: Record<SlotEquipamento, { linha: number; rotulo: string }> = {
  ...EQUIPAMENTO_PRINCIPAL,
  acessorioMaos: { linha: 11, rotulo: 'Anelar' },
};

export const COLUNAS_EQUIPAMENTO = { rotulo: 'J', nome: 'K', atributo: 'L', caracteristica: 'M' };

/** Tabela de atributos: cabeçalho na linha 17 e um atributo por linha de 18 a 25. */
export const ATRIBUTOS_TABELA = {
  linhaCabecalho: 17,
  rotuloCabecalho: 'Atributo',
  linhas: {
    VIT: 18,
    DEX: 19,
    CRM: 20,
    FRC: 21,
    INT: 22,
    RES: 23,
    PRE: 24,
    ENR: 25,
  } satisfies Record<Atributo, number>,
  colunas: {
    rotulo: 'A',
    multiplo: 'B',
    base: 'C',
    mais: 'D',
    menos: 'E',
    final: 'F',
    bonus: 'G',
  },
} as const;

/** Colunas da tabela de atributos que o mestre pode alterar (F e G são fórmulas). */
export const COLUNAS_ATRIBUTO_EDITAVEIS = ['multiplo', 'base', 'mais', 'menos'] as const;
export type ColunaAtributoEditavel = (typeof COLUNAS_ATRIBUTO_EDITAVEIS)[number];

/** Habilidades: rótulo "Habilidades" em J17; a primeira linha (J18) é a habilidade Legado. */
export const HABILIDADES = {
  coluna: 'J',
  linhaRotulo: 16,
  rotulo: 'Habilidades',
  primeiraLinha: 17,
  ultimaLinha: 25,
} as const;

/** Inventário: rótulo em A28; 5 linhas × 7 colunas = 35 espaços. */
export const INVENTARIO = {
  linhaRotulo: 27,
  rotulo: 'Inventário',
  linhas: [28, 29, 30, 31, 32],
  colunas: ['A', 'C', 'E', 'G', 'I', 'K', 'M'],
} as const;

export const CAPACIDADE_INVENTARIO = INVENTARIO.linhas.length * INVENTARIO.colunas.length;

/** Textos que a planilha usa para "vazio" (comparados sem acento e sem caixa). */
export const MARCADORES_VAZIO = ['', '?', '!', '-', 'n/a', 'dd/mm'];
/** Textos de exemplo da aba Base nas habilidades e no inventário, que também significam "vazio". */
export const MARCADORES_HABILIDADE = ['legado', 'extra'];
export const MARCADORES_INVENTARIO = ['consumivel', 'recurso simples'];
