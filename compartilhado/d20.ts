export type ClasseD20 = 'desastre' | 'ruim' | 'normal' | 'bom' | 'critico';

export function classeDoD20(natural: number): ClasseD20 {
  if (natural >= 20) return 'critico';
  if (natural >= 13) return 'bom';
  if (natural >= 10) return 'normal';
  if (natural >= 2) return 'ruim';
  return 'desastre';
}
