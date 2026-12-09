import { describe, expect, it } from 'vitest';
import { arquivos, validarArquivo, type NomeArquivo } from '../src/core/data/catalog.ts';
import { chaveBusca } from '../src/core/text.ts';

describe('dados do jogo', () => {
  it.each(Object.keys(arquivos) as NomeArquivo[])('%s é válido e sem duplicatas', (nome) => {
    expect(validarArquivo(nome)).toEqual([]);
  });
});

describe('chaveBusca', () => {
  it('ignora acentos, caixa e espaços extras', () => {
    expect(chaveBusca('  Adaga   de Aço ')).toBe('adaga de aco');
    expect(chaveBusca('ANÃO')).toBe(chaveBusca('anao'));
  });
});
