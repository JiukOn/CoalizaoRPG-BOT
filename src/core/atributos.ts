export const ATRIBUTOS = ['VIT', 'DEX', 'CRM', 'FRC', 'INT', 'RES', 'PRE', 'ENR'] as const;

export type Atributo = (typeof ATRIBUTOS)[number];

export const NOME_ATRIBUTO: Record<Atributo, string> = {
  VIT: 'Vitalidade',
  DEX: 'Destreza',
  CRM: 'Carisma',
  FRC: 'Força',
  INT: 'Inteligência',
  RES: 'Resiliência',
  PRE: 'Precisão',
  ENR: 'Energia',
};

export function ehAtributo(valor: string): valor is Atributo {
  return (ATRIBUTOS as readonly string[]).includes(valor);
}

/** Uma linha da tabela de atributos da ficha (colunas B a E da planilha). */
export interface LinhaAtributo {
  multiplo: number;
  base: number;
  mais: number;
  menos: number;
}

/**
 * Valor final do atributo, igual à fórmula da planilha:
 * `SE(base <= 0; 0; base × múltiplo + valor+ − valor−)`.
 */
export function valorFinal({ multiplo, base, mais, menos }: LinhaAtributo): number {
  if (base <= 0) return 0;
  return base * multiplo + mais - menos;
}

/** Bônus do atributo: +1 a cada 5 pontos finais (`QUOCIENTE(final; 5)` na planilha). */
export function bonusDe(final: number): number {
  return Math.trunc(final / 5);
}

/** Pontos de atributo recebidos ao chegar em cada nível (o nível 1 é a criação, com 25 pontos). */
export const PONTOS_POR_NIVEL: Readonly<Record<number, number>> = {
  1: 25,
  2: 3,
  3: 2,
  4: 3,
  5: 2,
  6: 3,
  7: 2,
  8: 3,
  9: 2,
  10: 3,
};

export const NIVEL_MAXIMO = 10;

/** Total de pontos de atributo acumulados até o nível informado. */
export function pontosAteNivel(nivel: number): number {
  let total = 0;
  for (let n = 1; n <= Math.min(nivel, NIVEL_MAXIMO); n++) total += PONTOS_POR_NIVEL[n] ?? 0;
  return total;
}
