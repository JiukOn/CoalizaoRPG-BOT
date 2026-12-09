/** Chave de busca: minúsculas, sem acentos e com espaços normalizados. */
export function chaveBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
