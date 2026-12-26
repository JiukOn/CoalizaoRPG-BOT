export interface LugarNaOrdem {
  nome: string;
  bonus: number;
  resultado: number;
}

export function porIniciativa(a: LugarNaOrdem, b: LugarNaOrdem): number {
  return b.resultado - a.resultado || b.bonus - a.bonus || a.nome.localeCompare(b.nome, 'pt');
}
