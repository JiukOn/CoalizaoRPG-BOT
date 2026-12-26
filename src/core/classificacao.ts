/**
 * Classificação oficial dos resultados (Regras Gerais de Coalizão).
 * Esta é a única tabela usada pelo bot: teste, investigação, furtividade e descanso partem dela.
 */

import { classeDoD20, type ClasseD20 } from '@coalizao/compartilhado/d20.ts';

export type { ClasseD20 };

export interface FaixaD20 {
  classe: ClasseD20;
  nome: string;
  min: number;
  max: number;
  descricao: string;
}

export const FAIXAS_D20: readonly FaixaD20[] = [
  {
    classe: 'desastre',
    nome: 'Desastre',
    min: 1,
    max: 1,
    descricao: 'Um fracasso catastrófico, com consequências graves e inesperadas.',
  },
  {
    classe: 'ruim',
    nome: 'Ruim',
    min: 2,
    max: 9,
    descricao: 'Um fracasso claro ou um sucesso com custos significativos.',
  },
  {
    classe: 'normal',
    nome: 'Normal',
    min: 10,
    max: 12,
    descricao: 'Um sucesso com pequenas imperfeições ou um resultado neutro.',
  },
  {
    classe: 'bom',
    nome: 'Bom',
    min: 13,
    max: 19,
    descricao: 'Um sucesso competente e eficaz na ação.',
  },
  {
    classe: 'critico',
    nome: 'Crítico',
    min: 20,
    max: 20,
    descricao: 'Um sucesso extraordinário, geralmente com efeitos adicionais poderosos.',
  },
];

function validarNatural(natural: number, faces: number): void {
  if (!Number.isInteger(natural) || natural < 1 || natural > faces) {
    throw new RangeError(`valor de d${faces} inválido: ${natural}`);
  }
}

/** Classifica o valor natural (sem bônus) de um d20. */
export function classificarD20(natural: number): FaixaD20 {
  validarNatural(natural, 20);
  const faixa = FAIXAS_D20.find((f) => f.classe === classeDoD20(natural));
  if (!faixa) throw new RangeError(`sem faixa para ${natural}`);
  return faixa;
}

export type ClasseD4 = 'pior' | 'ruim' | 'bom' | 'melhor';

export const FAIXAS_D4: readonly { classe: ClasseD4; nome: string }[] = [
  { classe: 'pior', nome: 'Pior' },
  { classe: 'ruim', nome: 'Ruim' },
  { classe: 'bom', nome: 'Bom' },
  { classe: 'melhor', nome: 'Melhor' },
];

/** Classifica um d4 de teste complementar (dano, defesa, cura, movimento). */
export function classificarD4(natural: number): { classe: ClasseD4; nome: string } {
  validarNatural(natural, 4);
  const faixa = FAIXAS_D4[natural - 1];
  if (!faixa) throw new RangeError(`sem faixa para ${natural}`);
  return faixa;
}
