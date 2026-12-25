import { describe, expect, it, vi } from 'vitest';
import type { ApiPlanilha } from '../src/sheets/cliente.ts';
import {
  adicionarHabilidade,
  adicionarItem,
  equiparItem,
  guardarItem,
  recompensar,
  removerHabilidade,
  removerItem,
} from '../src/sheets/edicoes.ts';
import { indiceColuna, type Celula, type Grade } from '../src/sheets/grade.ts';
import { INVENTARIO } from '../src/sheets/layout.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import { descansar, RESULTADOS_DESCANSO } from '../src/core/testes.ts';
import { rngFixo } from './helpers.ts';

const BASE: Record<string, Celula> = {
  A28: 'Inventário',
  J10: 'Mão Direita',
  J11: 'Mão Esquerda',
  J17: 'Habilidades',
  J18: 'Legado',
  D3: 'Nível',
  D4: 'XP',
  D5: 'Dinheiro',
};

function por(grade: Celula[][], a1: string, valor: Celula): void {
  const m = /^([A-Z]+)(\d+)$/.exec(a1);
  if (!m?.[1]) throw new Error(a1);
  const linha = (grade[Number(m[2]) - 1] ??= []);
  linha[indiceColuna(m[1])] = valor;
}

function aba(celulas: Record<string, Celula> = {}): Celula[][] {
  const grade: Celula[][] = Array.from({ length: 34 }, () => []);
  for (const [a, v] of Object.entries({ ...BASE, ...celulas })) por(grade, a, v);
  return grade;
}

describe('inventário', () => {
  it('soma ao item igual, usa espaços de exemplo e não toca nos ocupados', () => {
    const g = aba({ A29: 'Peixes (12)', C29: 'Consumível' });
    expect(adicionarItem(g, 'peixes', 3).escritas).toEqual([
      { celula: 'A29', valor: 'Peixes (15)' },
    ]);
    expect(adicionarItem(g, 'Corda', 1).escritas).toEqual([{ celula: 'C29', valor: 'Corda' }]);
    expect(adicionarItem(g, 'Flecha (10)', 1).resultado.total).toBe(10);
  });

  it('recusa quando está cheio ou quando a aba mudou de formato', () => {
    const cheio = Object.fromEntries(
      INVENTARIO.linhas.flatMap((l) => INVENTARIO.colunas.map((c) => [`${c}${l + 1}`, `${c}${l}`])),
    );
    expect(() => adicionarItem(aba(cheio), 'Corda', 1)).toThrow('cheio');
    expect(() => adicionarItem(aba({ A28: 'Mochila' }), 'Corda', 1)).toThrow('mudou de formato');
  });

  it('gasta, limpa a célula no fim e não deixa ficar negativo', () => {
    const g = aba({ A29: 'Peixes (3)', C29: 'Corda' });
    expect(removerItem(g, 'Peixes', 2).escritas).toEqual([{ celula: 'A29', valor: 'Peixes' }]);
    expect(removerItem(g, 'corda', 1).escritas).toEqual([{ celula: 'C29', valor: '' }]);
    expect(() => removerItem(g, 'Peixes', 4)).toThrow('Só há 3');
    expect(() => removerItem(g, 'Bota', 1)).toThrow('Não encontrei');
  });

  it('guardar e equipar de novo devolve atributo e característica', () => {
    const g = aba({ K10: 'Adaga (2)', L10: '?', M10: 'Afiada' });
    const guardado = guardarItem(g, 'maoDireita');
    for (const e of guardado.escritas) por(g, e.celula, e.valor);
    expect(g[28]?.[0]).toBe('Adaga (2) · - · Afiada');
    const equipado = equiparItem(g, 'Adaga', 'maoEsquerda');
    expect(equipado.escritas).toEqual([
      { celula: 'A29', valor: '' },
      { celula: 'K11', valor: 'Adaga (2)' },
      { celula: 'M11', valor: 'Afiada' },
    ]);
  });

  it('mantém o nome de um item que termina em número', () => {
    const g = aba({ K10: 'Adaga (2)' });
    expect(guardarItem(g, 'maoDireita').escritas[0]).toEqual({
      celula: 'A29',
      valor: 'Adaga (2) (1)',
    });
  });

  it('não equipa por cima de outro item', () => {
    const g = aba({ K10: 'Escudo', A29: 'Adaga' });
    expect(() => equiparItem(g, 'Adaga', 'maoDireita')).toThrow('já está ocupado');
  });
});

describe('habilidades', () => {
  it('põe no primeiro espaço livre, sem usar o do Legado nem repetir', () => {
    const g = aba({ J19: 'Voar', J20: 'Extra' });
    expect(adicionarHabilidade(g, 'Nadar', false).escritas).toEqual([
      { celula: 'J20', valor: 'Nadar' },
    ]);
    expect(adicionarHabilidade(g, 'Mordida', true).escritas[0]?.celula).toBe('J18');
    expect(() => adicionarHabilidade(g, 'voar', false)).toThrow('já tem');
    expect(removerHabilidade(g, 'voar').escritas).toEqual([{ celula: 'J19', valor: '' }]);
  });
});

describe('recompensa', () => {
  it('soma ao que existe e avisa quando dá para subir de nível', () => {
    const r = recompensar(aba({ E3: 2, E4: '30/40', E5: 100 }), 12, -40);
    expect(r.escritas).toEqual([
      { celula: 'E5', valor: 60 },
      { celula: 'E4', valor: '42/40' },
    ]);
    expect(r.resultado.podeSubir).toBe(true);
  });

  it('calcula o próximo nível quando a ficha está vazia', () => {
    expect(recompensar(aba({ E3: 3 }), 5, 0).escritas).toEqual([{ celula: 'E4', valor: '5/60' }]);
  });

  it('não apaga valores que não entende nem deixa negativo', () => {
    expect(() => recompensar(aba({ E5: 'muito' }), 0, 5)).toThrow('Não consegui ler');
    expect(() => recompensar(aba({ E4: '3/20/2026' }), 5, 0)).toThrow('Não consegui ler');
    expect(() => recompensar(aba({ E5: 10 }), 0, -11)).toThrow('só 10');
  });
});

describe('gravação na planilha', () => {
  function planilha(grade: Celula[][]) {
    return {
      listarAbas: vi.fn(() => Promise.resolve(['Base', 'Ravi'])),
      lerIntervalos: vi.fn((): Promise<Grade[]> => Promise.resolve([structuredClone(grade)])),
      escreverCelulas: vi.fn(
        async (valores: readonly { intervalo: string; valor: string | number }[]) => {
          await new Promise((r) => setTimeout(r, 5));
          for (const v of valores) por(grade, v.intervalo.split('!')[1] ?? '', v.valor);
        },
      ),
      duplicarAba: vi.fn(() => Promise.resolve(77)),
      apagarAba: vi.fn(() => Promise.resolve()),
    } satisfies ApiPlanilha;
  }

  it('duas mudanças ao mesmo tempo não se perdem', async () => {
    const grade = aba({ E5: 0 });
    const repo = new RepositorioFichas(planilha(grade));
    await Promise.all([10, 20, 30].map((n) => repo.alterar('Ravi', (g) => recompensar(g, 0, n))));
    expect(grade[4]?.[4]).toBe(60);
  });

  it('uma mudança recusada não escreve nada e não trava a seguinte', async () => {
    const api = planilha(aba({ E5: 5 }));
    const repo = new RepositorioFichas(api);
    await expect(repo.alterar('Ravi', (g) => recompensar(g, 0, -9))).rejects.toThrow('só 5');
    expect(api.escreverCelulas).not.toHaveBeenCalled();
    await repo.alterar('Ravi', (g) => recompensar(g, 0, 1));
    expect(api.escreverCelulas).toHaveBeenCalledTimes(1);
  });

  it('se a resposta se perde mas o valor entrou, não acusa falha', async () => {
    const grade = aba({ E5: 5 });
    const api = planilha(grade);
    const intervalos = api.lerIntervalos.getMockImplementation();
    api.escreverCelulas.mockImplementationOnce((valores) => {
      for (const v of valores) por(grade, v.intervalo.split('!')[1] ?? '', v.valor);
      return Promise.reject(new Error('tempo esgotado'));
    });
    api.lerIntervalos
      .mockImplementationOnce(intervalos ?? (() => Promise.resolve([])))
      .mockResolvedValueOnce([[[9]]]);
    const r = await new RepositorioFichas(api).alterar('Ravi', (g) => recompensar(g, 0, 4));
    expect(r.dinheiro).toBe(9);
    api.escreverCelulas.mockRejectedValueOnce(new Error('tempo esgotado'));
    await expect(
      new RepositorioFichas(api).alterar('Ravi', (g) => recompensar(g, 0, 4)),
    ).rejects.toThrow('tempo esgotado');
  });

  it('apaga só a aba recém-criada se o preenchimento falhar', async () => {
    const api = planilha(aba());
    api.escreverCelulas.mockRejectedValueOnce(new Error('caiu'));
    const ficha = { aba: 'Ravi', nome: 'Ravi', historia: ['a', 'b'], atributos: {} };
    await expect(new RepositorioFichas(api).criarFicha(ficha as never)).rejects.toThrow('caiu');
    expect(api.duplicarAba).toHaveBeenCalledWith('Base', 'Ravi 2');
    expect(api.apagarAba).toHaveBeenCalledWith(77);
  });
});

describe('descansar', () => {
  it('segue as faixas da regra', () => {
    expect(descansar('normal', rngFixo(1)).efeito).toBe(RESULTADOS_DESCANSO.desastre);
    expect(descansar('vantagem', rngFixo(9, 13)).efeito).toBe(RESULTADOS_DESCANSO.bom);
    expect(descansar('normal', rngFixo(20)).efeito).toBe(RESULTADOS_DESCANSO.critico);
  });
});
