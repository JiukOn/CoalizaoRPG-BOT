import { describe, expect, it } from 'vitest';
import { lerExpressao, rngPadrao, rolar, rolarD20 } from '../src/core/dados.ts';
import { rngFixo } from './helpers.ts';

describe('lerExpressao', () => {
  it.each([
    ['d20', { quantidade: 1, faces: 20, modificador: 0 }],
    ['3d6', { quantidade: 3, faces: 6, modificador: 0 }],
    ['2D8+3', { quantidade: 2, faces: 8, modificador: 3 }],
    ['1d4 - 1', { quantidade: 1, faces: 4, modificador: -1 }],
  ])('lê %s', (texto, esperado) => {
    expect(lerExpressao(texto)).toEqual(esperado);
  });

  it.each(['', 'abc', '0d6', '101d6', '1d1', '1d1001', '1d6+1001', 'd', '2d6*2'])(
    'rejeita %j',
    (texto) => {
      expect(lerExpressao(texto)).toBeNull();
    },
  );
});

describe('rolar', () => {
  it('soma os dados e o modificador', () => {
    const r = rolar({ quantidade: 3, faces: 6, modificador: 2 }, rngFixo(1, 4, 6));
    expect(r.valores).toEqual([1, 4, 6]);
    expect(r.total).toBe(13);
    expect(r.expressao).toBe('3d6+2');
  });

  it('o RNG padrão fica dentro do intervalo', () => {
    for (let i = 0; i < 500; i++) {
      const v = rngPadrao(1, 20);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(20);
    }
  });
});

describe('rolarD20', () => {
  it('normal usa um dado', () => {
    expect(rolarD20('normal', rngFixo(7))).toEqual({ modo: 'normal', dados: [7], natural: 7 });
  });

  it('vantagem fica com o maior', () => {
    expect(rolarD20('vantagem', rngFixo(4, 15)).natural).toBe(15);
  });

  it('desvantagem fica com o menor', () => {
    expect(rolarD20('desvantagem', rngFixo(4, 15)).natural).toBe(4);
  });
});
