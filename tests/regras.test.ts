import { describe, expect, it } from 'vitest';
import type { Ficha } from '../src/core/ficha.ts';
import { limitesDe } from '../src/core/limites.ts';
import { bonusDe, pontosAteNivel, valorFinal } from '../src/core/atributos.ts';
import { classificarD20, classificarD4 } from '../src/core/classificacao.ts';
import {
  atacar,
  furtividade,
  furtividadeContraDificuldade,
  investigar,
  nivelInvestigacao,
  ordenarIniciativa,
  rolarIniciativa,
  testeAtributo,
} from '../src/core/testes.ts';
import { rngFixo } from './helpers.ts';

describe('atributos', () => {
  it('segue a fórmula da planilha', () => {
    expect(valorFinal({ multiplo: 1, base: 4, mais: 2, menos: 0 })).toBe(6);
    expect(valorFinal({ multiplo: 2, base: 3, mais: 0, menos: 1 })).toBe(5);
    expect(valorFinal({ multiplo: 1, base: 0, mais: 5, menos: 0 })).toBe(0);
  });

  it('dá +1 de bônus a cada 5 pontos', () => {
    expect([0, 4, 5, 9, 10, 14, 15].map(bonusDe)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it('acumula os pontos por nível', () => {
    expect(pontosAteNivel(1)).toBe(25);
    expect(pontosAteNivel(2)).toBe(28);
    expect(pontosAteNivel(10)).toBe(25 + 3 + 2 + 3 + 2 + 3 + 2 + 3 + 2 + 3);
    expect(pontosAteNivel(15)).toBe(pontosAteNivel(10));
  });
});

describe('classificação', () => {
  it.each([
    [1, 'desastre'],
    [2, 'ruim'],
    [9, 'ruim'],
    [10, 'normal'],
    [12, 'normal'],
    [13, 'bom'],
    [19, 'bom'],
    [20, 'critico'],
  ])('d20 = %i é %s', (natural, classe) => {
    expect(classificarD20(natural).classe).toBe(classe);
  });

  it('d4 vai de Pior a Melhor', () => {
    expect([1, 2, 3, 4].map((n) => classificarD4(n).nome)).toEqual([
      'Pior',
      'Ruim',
      'Bom',
      'Melhor',
    ]);
  });

  it('recusa valores impossíveis', () => {
    expect(() => classificarD20(0)).toThrow(RangeError);
    expect(() => classificarD20(21)).toThrow(RangeError);
    expect(() => classificarD4(5)).toThrow(RangeError);
  });
});

describe('testeAtributo', () => {
  it('passa ao igualar a dificuldade', () => {
    const r = testeAtributo({ bonus: 3, dificuldade: 15 }, rngFixo(12));
    expect(r.total).toBe(15);
    expect(r.sucesso).toBe(true);
    expect(r.faixa.classe).toBe('normal');
  });

  it('falha abaixo da dificuldade', () => {
    expect(testeAtributo({ bonus: 3, dificuldade: 15 }, rngFixo(11)).sucesso).toBe(false);
  });

  it('soma modificadores extras', () => {
    expect(testeAtributo({ bonus: 1, dificuldade: 10, modificador: -2 }, rngFixo(10)).total).toBe(
      9,
    );
  });

  it('1 natural sempre falha, mesmo com bônus alto', () => {
    const r = testeAtributo({ bonus: 30, dificuldade: 5 }, rngFixo(1));
    expect(r.sucesso).toBe(false);
    expect(r.faixa.classe).toBe('desastre');
  });

  it('20 natural sempre passa', () => {
    expect(testeAtributo({ bonus: 0, dificuldade: 40 }, rngFixo(20)).sucesso).toBe(true);
  });

  it('usa o maior dado com vantagem', () => {
    const r = testeAtributo({ bonus: 0, dificuldade: 15, modo: 'vantagem' }, rngFixo(3, 16));
    expect(r.rolagem.dados).toEqual([3, 16]);
    expect(r.sucesso).toBe(true);
  });

  it('recusa dificuldade fora do intervalo', () => {
    expect(() => testeAtributo({ bonus: 0, dificuldade: 0 })).toThrow(RangeError);
    expect(() => testeAtributo({ bonus: 0, dificuldade: 1.5 })).toThrow(RangeError);
  });
});

describe('investigar', () => {
  it.each([
    [8, 'muito-facil'],
    [10, 'comum'],
    [12, 'comum'],
    [16, 'complexa'],
    [17, 'oculta'],
    [20, 'oculta'],
  ])('dificuldade %i é %s', (dif, nivel) => {
    expect(nivelInvestigacao(dif)).toBe(nivel);
  });

  it.each([
    [1, 'desastre'],
    [3, 'ruim'],
    [7, 'normal'],
    [9, null],
  ])('dado natural %i gera complicação %s', (natural, complicacao) => {
    expect(investigar({ bonus: 0, dificuldade: 12 }, rngFixo(natural)).complicacao).toBe(
      complicacao,
    );
  });
});

describe('furtividade', () => {
  it('precisa superar, não só igualar, o observador', () => {
    expect(furtividade({ bonus: 2, bonusObservador: 2 }, rngFixo(10, 10)).sucesso).toBe(false);
    expect(furtividade({ bonus: 3, bonusObservador: 2 }, rngFixo(10, 10)).sucesso).toBe(true);
  });

  it.each([
    [1, 'desastre'],
    [4, 'ruim'],
    [8, 'normal'],
  ])('falha com dado natural %i é %s', (natural, falha) => {
    expect(furtividade({ bonus: 0, bonusObservador: 10 }, rngFixo(natural, 20)).falha).toBe(falha);
  });

  it('20 natural passa mesmo perdendo no total', () => {
    const r = furtividade({ bonus: 0, bonusObservador: 15 }, rngFixo(20, 20));
    expect(r.sucesso).toBe(true);
    expect(r.falha).toBeNull();
  });
});

describe('furtividade contra dificuldade', () => {
  it('passa ao igualar a dificuldade', () => {
    const r = furtividadeContraDificuldade({ bonus: 2, dificuldade: 12 }, rngFixo(10));
    expect(r.sucesso).toBe(true);
    expect(r.falha).toBeNull();
  });

  it.each([
    [1, 'desastre'],
    [5, 'ruim'],
    [9, 'normal'],
    [10, null],
  ])('falha com dado natural %i é %s', (natural, falha) => {
    const r = furtividadeContraDificuldade({ bonus: 0, dificuldade: 15 }, rngFixo(natural));
    expect(r.sucesso).toBe(false);
    expect(r.falha).toBe(falha);
  });
});

describe('atacar', () => {
  it('só acerta se o total do atacante for maior', () => {
    expect(atacar({ bonus: 2, bonusAlvo: 2 }, rngFixo(10, 10)).acertou).toBe(false);
    expect(atacar({ bonus: 3, bonusAlvo: 2 }, rngFixo(10, 10)).acertou).toBe(true);
    expect(atacar({ bonus: 2, bonusAlvo: 2, modificador: 1 }, rngFixo(10, 10)).acertou).toBe(true);
  });

  it('20 natural acerta e 1 natural erra, seja qual for o total', () => {
    expect(atacar({ bonus: 0, bonusAlvo: 30 }, rngFixo(20, 20)).acertou).toBe(true);
    expect(atacar({ bonus: 30, bonusAlvo: 0 }, rngFixo(1, 1)).acertou).toBe(false);
  });
});

describe('limites da ficha', () => {
  const com = (FRC: number, DEX: number) =>
    ({ FRC: { bonus: FRC }, DEX: { bonus: DEX } }) as unknown as Ficha['atributos'];

  it('calcula carga, movimento e alcance da aura', () => {
    expect(limitesDe({ atributos: com(3, 2), nivel: 5 })).toEqual({
      cargaKg: 110,
      metrosPorTurno: 8,
      quilometrosPorDia: 2,
      alcanceAura: 11,
    });
  });

  it('sem bônus, mantém o mínimo do manual', () => {
    expect(limitesDe({ atributos: com(0, 0), nivel: null })).toEqual({
      cargaKg: 50,
      metrosPorTurno: 4,
      quilometrosPorDia: 1,
      alcanceAura: 7,
    });
  });
});

describe('iniciativa', () => {
  it('soma o bônus e ordena do maior para o menor, desempatando pelo bônus', () => {
    const a = rolarIniciativa({ nome: 'Ravi', bonus: 1 }, rngFixo(14));
    const b = rolarIniciativa({ nome: 'Ling', bonus: 3 }, rngFixo(12));
    const c = rolarIniciativa({ nome: 'Lobo', bonus: 0 }, rngFixo(18));
    expect(ordenarIniciativa([a, b, c]).map((p) => p.nome)).toEqual(['Lobo', 'Ling', 'Ravi']);
  });
});
