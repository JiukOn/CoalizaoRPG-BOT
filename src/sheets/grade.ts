/** Valor de uma célula como a API do Sheets devolve com `UNFORMATTED_VALUE`. */
export type Celula = string | number | boolean | null;

/** Grade de células, linha a linha, começando em A1 (índices base 0). */
export type Grade = readonly (readonly Celula[] | undefined)[];

const A = 'A'.charCodeAt(0);

/** "A" → 0, "N" → 13, "AA" → 26. */
export function indiceColuna(letra: string): number {
  let n = 0;
  for (const ch of letra.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - A + 1);
  return n - 1;
}

export function letraColuna(indice: number): string {
  let s = '';
  let n = indice + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(A + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Endereço A1 a partir de coluna e linha (linha base 0). */
export function enderecoA1(coluna: string, linha: number): string {
  return `${coluna}${linha + 1}`;
}

export function celula(grade: Grade, coluna: string, linha: number): Celula {
  return grade[linha]?.[indiceColuna(coluna)] ?? null;
}

/** Texto da célula sem espaços nas pontas ('' para vazia). */
export function texto(grade: Grade, coluna: string, linha: number): string {
  const v = celula(grade, coluna, linha);
  return v === null ? '' : String(v).trim();
}

/** Nome da aba entre aspas simples para uso em intervalos ("'Aba do Ravi'!A1:N34"). */
export function intervalo(aba: string, a1: string): string {
  return `'${aba.replace(/'/g, "''")}'!${a1}`;
}
