import { venceDificuldade } from '@coalizao/compartilhado/d20.ts';
import type { Atributo } from './atributos.ts';
import { classificarD20, type FaixaD20 } from './classificacao.ts';
import { rngPadrao, rolarD20, type Modo, type Rng, type RolagemD20 } from './dados.ts';

export const DIFICULDADE_MIN = 1;
export const DIFICULDADE_MAX = 60;

function validarDificuldade(dificuldade: number): void {
  if (
    !Number.isInteger(dificuldade) ||
    dificuldade < DIFICULDADE_MIN ||
    dificuldade > DIFICULDADE_MAX
  ) {
    throw new RangeError(
      `dificuldade deve ser um inteiro entre ${DIFICULDADE_MIN} e ${DIFICULDADE_MAX}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Teste de atributo
// ---------------------------------------------------------------------------

export interface EntradaTeste {
  bonus: number;
  dificuldade: number;
  modo?: Modo;
  /** Outros bônus ou penalidades (habilidades, equipamentos, condições). */
  modificador?: number;
}

export interface ResultadoTeste {
  rolagem: RolagemD20;
  bonus: number;
  modificador: number;
  total: number;
  dificuldade: number;
  sucesso: boolean;
  /** Classificação pelo dado natural (Desastre … Crítico). */
  faixa: FaixaD20;
}

/**
 * Teste de atributo: 1d20 + bônus (+ modificadores) contra a dificuldade; sucesso se igualar ou superar.
 * O 1 natural (Desastre) sempre falha e o 20 natural (Crítico) sempre acerta.
 */
export function testeAtributo(entrada: EntradaTeste, rng: Rng = rngPadrao): ResultadoTeste {
  validarDificuldade(entrada.dificuldade);
  const modificador = entrada.modificador ?? 0;
  const rolagem = rolarD20(entrada.modo ?? 'normal', rng);
  const total = rolagem.natural + entrada.bonus + modificador;
  const faixa = classificarD20(rolagem.natural);
  const sucesso = venceDificuldade(faixa.classe, total, entrada.dificuldade);
  return {
    rolagem,
    bonus: entrada.bonus,
    modificador,
    total,
    dificuldade: entrada.dificuldade,
    sucesso,
    faixa,
  };
}

// ---------------------------------------------------------------------------
// Investigação
// ---------------------------------------------------------------------------

export const ATRIBUTOS_INVESTIGACAO = [
  'INT',
  'PRE',
  'CRM',
  'RES',
] as const satisfies readonly Atributo[];

export type NivelDificuldadeInvestigacao = 'muito-facil' | 'comum' | 'complexa' | 'oculta';

export const NIVEIS_INVESTIGACAO: Record<
  NivelDificuldadeInvestigacao,
  { nome: string; referencia: number; descricao: string }
> = {
  'muito-facil': {
    nome: 'Muito Fácil',
    referencia: 8,
    descricao: 'Uma pista evidente ou um problema simples de resolver.',
  },
  comum: {
    nome: 'Comum',
    referencia: 12,
    descricao: 'Uma descoberta que exige alguma atenção ou esforço.',
  },
  complexa: {
    nome: 'Complexa',
    referencia: 16,
    descricao: 'Uma informação bem escondida ou um enigma desafiador.',
  },
  oculta: {
    nome: 'Oculta/Proibida',
    referencia: 18,
    descricao: 'Um segredo guardado a sete chaves, acessível apenas a mentes excepcionais.',
  },
};

/** Nível de dificuldade de investigação mais próximo de um valor numérico (8 / 12 / 16 / 18–20). */
export function nivelInvestigacao(dificuldade: number): NivelDificuldadeInvestigacao {
  if (dificuldade <= 8) return 'muito-facil';
  if (dificuldade <= 12) return 'comum';
  if (dificuldade <= 16) return 'complexa';
  return 'oculta';
}

export type ComplicacaoInvestigacao = 'desastre' | 'ruim' | 'normal';

export const COMPLICACOES_INVESTIGACAO: Record<ComplicacaoInvestigacao, string> = {
  desastre:
    'A investigação leva a uma pista falsa, ativa uma armadilha inesperada ou causa um trauma psicológico (role 1d20 para um efeito psicológico leve).',
  ruim: 'Você encontra uma pista, mas ela está incompleta ou foi mal interpretada, levando a conclusões erradas.',
  normal:
    'A pista encontrada é vaga, exigindo uma nova ação ou um esforço adicional para ser compreendida.',
};

/** Complicação pela faixa do dado natural: 1 Desastre, 2–5 Ruim, 6–8 Normal. */
export function complicacaoInvestigacao(natural: number): ComplicacaoInvestigacao | null {
  if (natural === 1) return 'desastre';
  if (natural <= 5) return 'ruim';
  if (natural <= 8) return 'normal';
  return null;
}

export interface ResultadoInvestigacao extends ResultadoTeste {
  nivel: NivelDificuldadeInvestigacao;
  complicacao: ComplicacaoInvestigacao | null;
}

export function investigar(entrada: EntradaTeste, rng: Rng = rngPadrao): ResultadoInvestigacao {
  const teste = testeAtributo(entrada, rng);
  return {
    ...teste,
    nivel: nivelInvestigacao(entrada.dificuldade),
    complicacao: complicacaoInvestigacao(teste.rolagem.natural),
  };
}

// ---------------------------------------------------------------------------
// Furtividade (teste contestado)
// ---------------------------------------------------------------------------

export const ATRIBUTOS_FURTIVIDADE = ['DEX', 'PRE', 'CRM'] as const satisfies readonly Atributo[];
export type AtributoFurtividade = (typeof ATRIBUTOS_FURTIVIDADE)[number];

/** Atributo que o observador usa contra cada atributo de furtividade (PRE×DEX, INT×CRM, DEX×PRE). */
export const CONTRAPARTE_FURTIVIDADE: Record<AtributoFurtividade, Atributo> = {
  DEX: 'PRE',
  CRM: 'INT',
  PRE: 'DEX',
};

export type FalhaFurtividade = 'desastre' | 'ruim' | 'normal';

export const FALHAS_FURTIVIDADE: Record<FalhaFurtividade, string> = {
  desastre: 'Você faz barulho, chama a atenção imediatamente ou aciona uma armadilha.',
  ruim: 'Você é percebido, mas pode tentar se justificar com um teste de Carisma (CRM).',
  normal: 'Você permanece oculto apenas parcialmente, com ações limitadas.',
};

export interface EntradaFurtividade {
  bonus: number;
  bonusObservador: number;
  modo?: Modo;
  modificador?: number;
}

export interface ResultadoFurtividade {
  jogador: RolagemD20;
  totalJogador: number;
  observador: RolagemD20;
  totalObservador: number;
  sucesso: boolean;
  faixa: FaixaD20;
  /** Gravidade da falha pela faixa do dado natural; `null` quando passa. */
  falha: FalhaFurtividade | null;
}

function falhaFurtividade(natural: number): FalhaFurtividade | null {
  if (natural === 1) return 'desastre';
  if (natural <= 5) return 'ruim';
  if (natural <= 9) return 'normal';
  return null;
}

export interface ResultadoFurtividadeFixa extends ResultadoTeste {
  falha: FalhaFurtividade | null;
}

export function furtividadeContraDificuldade(
  entrada: EntradaTeste,
  rng: Rng = rngPadrao,
): ResultadoFurtividadeFixa {
  const teste = testeAtributo(entrada, rng);
  return { ...teste, falha: teste.sucesso ? null : falhaFurtividade(teste.rolagem.natural) };
}

/**
 * Furtividade contra um observador: o jogador precisa superar (não só igualar) o resultado do observador.
 * O 1 natural sempre falha e o 20 natural sempre passa.
 */
export function furtividade(
  entrada: EntradaFurtividade,
  rng: Rng = rngPadrao,
): ResultadoFurtividade {
  const jogador = rolarD20(entrada.modo ?? 'normal', rng);
  const observador = rolarD20('normal', rng);
  const totalJogador = jogador.natural + entrada.bonus + (entrada.modificador ?? 0);
  const totalObservador = observador.natural + entrada.bonusObservador;
  const faixa = classificarD20(jogador.natural);
  const sucesso =
    faixa.classe === 'critico' || (faixa.classe !== 'desastre' && totalJogador > totalObservador);

  const falha = sucesso ? null : falhaFurtividade(jogador.natural);

  return { jogador, totalJogador, observador, totalObservador, sucesso, faixa, falha };
}

// ---------------------------------------------------------------------------
// Ataque
// ---------------------------------------------------------------------------

export type TipoAtaque = 'corpo-a-corpo' | 'preciso' | 'distancia' | 'energetico';

export const TIPOS_ATAQUE: Record<
  TipoAtaque,
  { nome: string; ataque: Atributo; defesa: Atributo }
> = {
  'corpo-a-corpo': { nome: 'Corpo a corpo', ataque: 'FRC', defesa: 'FRC' },
  preciso: { nome: 'Lâmina cortante, com precisão', ataque: 'PRE', defesa: 'FRC' },
  distancia: { nome: 'À distância', ataque: 'PRE', defesa: 'FRC' },
  energetico: { nome: 'Habilidade energética', ataque: 'ENR', defesa: 'RES' },
};

export interface EntradaAtaque {
  bonus: number;
  bonusAlvo: number;
  modo?: Modo;
  modificador?: number;
}

export interface ResultadoAtaque {
  atacante: RolagemD20;
  totalAtacante: number;
  alvo: RolagemD20;
  totalAlvo: number;
  acertou: boolean;
  faixa: FaixaD20;
}

export function atacar(entrada: EntradaAtaque, rng: Rng = rngPadrao): ResultadoAtaque {
  const atacante = rolarD20(entrada.modo ?? 'normal', rng);
  const alvo = rolarD20('normal', rng);
  const totalAtacante = atacante.natural + entrada.bonus + (entrada.modificador ?? 0);
  const totalAlvo = alvo.natural + entrada.bonusAlvo;
  const faixa = classificarD20(atacante.natural);
  const acertou =
    faixa.classe === 'critico' || (faixa.classe !== 'desastre' && totalAtacante > totalAlvo);
  return { atacante, totalAtacante, alvo, totalAlvo, acertou, faixa };
}

// ---------------------------------------------------------------------------
// Iniciativa
// ---------------------------------------------------------------------------

export interface Participante {
  nome: string;
  bonus: number;
}

export interface EntradaIniciativa extends Participante {
  rolagem: number;
  resultado: number;
}

export function rolarIniciativa(p: Participante, rng: Rng = rngPadrao): EntradaIniciativa {
  const rolagem = rng(1, 20);
  return { ...p, rolagem, resultado: rolagem + p.bonus };
}

/** Ordem de turno: maior resultado primeiro; empate decidido pelo maior bônus, depois pelo nome. */
export function ordenarIniciativa(lista: readonly EntradaIniciativa[]): EntradaIniciativa[] {
  return [...lista].sort(
    (a, b) => b.resultado - a.resultado || b.bonus - a.bonus || a.nome.localeCompare(b.nome, 'pt'),
  );
}

// ---------------------------------------------------------------------------
// Descanso
// ---------------------------------------------------------------------------

export const RESULTADOS_DESCANSO: Record<FaixaD20['classe'], string> = {
  desastre:
    'Você perde 1 ponto de RES temporariamente, não recupera nada e sofre um efeito adverso, como pesadelos ou uma noite mal dormida.',
  ruim: 'Diminua em até 1 ponto os valores negativos de VIT e de ENR. O descanso dura até 4 horas.',
  normal:
    'Diminua em até 1 ponto os valores negativos de todos os atributos. O descanso dura até 6 horas.',
  bom: 'Corte pela metade todos os valores negativos da ficha. Você pode fazer um teste para desativar efeitos psicológicos e um de cura de doenças. O descanso dura até 8 horas.',
  critico:
    'Todos os valores negativos voltam a zero. Você desativa um efeito psicológico sem teste e pode fazer o teste de cura de doenças.',
};

export function descansar(
  modo: Modo = 'normal',
  rng: Rng = rngPadrao,
): { rolagem: RolagemD20; faixa: FaixaD20; efeito: string } {
  const rolagem = rolarD20(modo, rng);
  const faixa = classificarD20(rolagem.natural);
  return { rolagem, faixa, efeito: RESULTADOS_DESCANSO[faixa.classe] };
}
