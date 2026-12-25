import type { Personagem } from './ficha.ts';

export interface Limites {
  cargaKg: number;
  metrosPorTurno: number;
  quilometrosPorDia: number;
  alcanceAura: number;
}

export function limitesDe(p: Pick<Personagem, 'atributos' | 'nivel'>): Limites {
  const forca = p.atributos.FRC.bonus;
  const destreza = p.atributos.DEX.bonus;
  return {
    cargaKg: 50 + 20 * Math.max(0, forca),
    metrosPorTurno: Math.max(4, destreza * 4),
    quilometrosPorDia: Math.max(1, destreza),
    alcanceAura: 6 + (p.nivel ?? 1),
  };
}
