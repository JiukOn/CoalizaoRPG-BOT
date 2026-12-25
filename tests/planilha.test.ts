import { describe, expect, it, vi } from 'vitest';
import { CacheTemporario } from '../src/sheets/cache.ts';
import type { ApiPlanilha } from '../src/sheets/cliente.ts';
import {
  indiceColuna,
  intervalo,
  letraColuna,
  type Celula,
  type Grade,
} from '../src/sheets/grade.ts';
import { lerGuilda } from '../src/sheets/guilda.ts';
import { ALTURA_BLOCO, CAMPOS_PRINCIPAL } from '../src/sheets/layout.ts';
import { lerFicha, lerItemInventario } from '../src/sheets/parser.ts';
import {
  ErroEdicao,
  RepositorioFichas,
  ehAbaPersonagem,
  prepararValor,
} from '../src/sheets/repositorio.ts';

/** Monta uma grade a partir de endereços A1. */
function montar(celulas: Record<string, Celula>): Celula[][] {
  const grade: Celula[][] = [];
  for (const [a1, valor] of Object.entries(celulas)) {
    const m = /^([A-Z]+)(\d+)$/.exec(a1);
    if (!m?.[1] || !m[2]) throw new Error(a1);
    const linha = Number(m[2]) - 1;
    const linhaAtual = (grade[linha] ??= []);
    linhaAtual[indiceColuna(m[1])] = valor;
  }
  for (let i = 0; i < grade.length; i++) grade[i] ??= [];
  return grade;
}

/** Rótulos da aba Base, deslocados para o topo de um bloco. */
function rotulos(topo = 0, extra = false): Record<string, Celula> {
  const r: Record<string, Celula> = {};
  const set = (col: string, linha: number, v: Celula) => (r[`${col}${topo + linha + 1}`] = v);
  for (const [nome, pos] of Object.entries(CAMPOS_PRINCIPAL)) {
    if (extra && ['apelido', 'altura', 'aniversario', 'efeito'].includes(nome)) continue;
    if (extra && nome === 'observacao') continue;
    set(pos.rotulo.coluna, pos.rotulo.linha, pos.rotulo.texto);
  }
  if (extra) set('A', 14, 'Observação');
  set('A', 17, 'Atributo');
  ['VIT', 'DEX', 'CRM', 'FRC', 'INT', 'RES', 'PRE', 'ENR'].forEach((a, i) => set('A', 18 + i, a));
  const slots: [number, string][] = [
    [2, 'Cabeça'],
    [3, 'Rosto'],
    [5, 'Pescoço'],
    [6, 'Corpo'],
    [9, 'Mão Direita'],
    [10, 'Mão Esquerda'],
    [11, extra ? 'Anelar' : 'Acessórios das Mãos'],
    [13, 'Perna'],
    [14, 'Pé'],
  ];
  for (const [l, t] of slots) set('J', l, t);
  set('J', 16, 'Habilidades');
  set('A', 27, 'Inventário');
  return r;
}

const fichaExemplo = montar({
  ...rotulos(),
  B1: 'Ravi Andarilho',
  H1: 'Ravi',
  B3: 26,
  E3: 6,
  H3: 1.82,
  B4: 'Humano/Elfo',
  E4: '22/120',
  B5: 'Júbilo',
  E5: 12420,
  H5: '29/02',
  B9: 'Aura do Caos',
  E9: '?',
  B11: 'Nasceu no porto.',
  B12: 'Virou marinheiro.',
  B17: 'Recluso',
  B19: 2,
  C19: 12,
  D19: 0,
  E19: 0,
  F19: 24,
  G19: 4,
  B20: 1.5,
  C20: 5,
  D20: 2,
  E20: 0,
  // DEX sem fórmula: o leitor recalcula
  K3: 'Chapéu de Couro [14]',
  L3: '1 DEX',
  J8: 'Bico',
  K8: 'Bico de Ferro',
  J18: 'Mordida',
  J19: 'Voar',
  J20: 'Extra',
  A29: 'Peixes (12)',
  C29: 'Consumível',
  E29: 'Corda',
});

describe('grade', () => {
  it('converte colunas', () => {
    expect(['A', 'N', 'Z', 'AA'].map(indiceColuna)).toEqual([0, 13, 25, 26]);
    expect([0, 13, 25, 26].map(letraColuna)).toEqual(['A', 'N', 'Z', 'AA']);
  });

  it('escapa aspas no nome da aba', () => {
    expect(intervalo("D'Ark", 'A1')).toBe("'D''Ark'!A1");
  });
});

describe('lerFicha', () => {
  const ficha = lerFicha('Ravi', fichaExemplo);

  it('lê os campos do bloco principal', () => {
    expect(ficha).toMatchObject({
      nome: 'Ravi Andarilho',
      apelido: 'Ravi',
      idade: 26,
      nivel: 6,
      xp: { atual: 22, proximo: 120 },
      dinheiro: 12420,
      especie: 'Humano/Elfo',
      altura: '1.82',
      aniversario: '29/02',
      aura: 'Aura do Caos',
      guilda: null,
      historia: 'Nasceu no porto. Virou marinheiro.',
      classe: 'Recluso',
    });
  });

  it('não gera avisos com o layout certo', () => {
    expect(ficha.avisos).toEqual([]);
  });

  it('lê atributos e recalcula quando a fórmula está vazia', () => {
    expect(ficha.atributos.VIT).toEqual({
      multiplo: 2,
      base: 12,
      mais: 0,
      menos: 0,
      final: 24,
      bonus: 4,
    });
    expect(ficha.atributos.DEX.final).toBe(9.5);
    expect(ficha.atributos.DEX.bonus).toBe(1);
    expect(ficha.atributos.FRC).toMatchObject({ multiplo: 1, base: 0, final: 0, bonus: 0 });
  });

  it('separa o legado e ignora textos de exemplo', () => {
    expect(ficha.legado).toBe('Mordida');
    expect(ficha.habilidades).toEqual(['Voar']);
  });

  it('lê equipamentos, inclusive slots criados à mão', () => {
    expect(ficha.equipamento.cabeca).toEqual({
      nome: 'Chapéu de Couro [14]',
      atributo: '1 DEX',
      caracteristica: null,
    });
    expect(ficha.equipamento.Bico?.nome).toBe('Bico de Ferro');
    expect(ficha.equipamento.corpo).toBeUndefined();
  });

  it('lê o inventário com quantidades', () => {
    expect(ficha.inventario).toEqual([
      { texto: 'Peixes (12)', nome: 'Peixes', quantidade: 12 },
      { texto: 'Corda', nome: 'Corda', quantidade: 1 },
    ]);
  });

  it('avisa quando o layout muda ou um valor é inválido', () => {
    const grade = montar({ ...rotulos(), A1: 'Nombre', B1: 'X', B3: 'vinte', E4: 'muito' });
    const avisos = lerFicha('X', grade).avisos;
    expect(avisos).toContain('rótulo em A1 é "Nombre", esperado "Nome"');
    expect(avisos.some((a) => a.startsWith('B3'))).toBe(true);
    expect(avisos.some((a) => a.startsWith('E4'))).toBe(true);
  });

  it('lê blocos extras preenchidos e ignora os vazios', () => {
    const topo = ALTURA_BLOCO;
    const grade = montar({
      ...rotulos(),
      B1: 'Principal',
      ...rotulos(topo, true),
      [`B${topo + 1}`]: 'Familiar',
      [`E${topo + 3}`]: 2,
      ...rotulos(topo * 2, true),
    });
    const f = lerFicha('X', grade);
    expect(f.extras.map((e) => e.nome)).toEqual(['Familiar']);
    expect(f.extras[0]?.nivel).toBe(2);
    expect(f.avisos).toEqual([]);
  });
});

describe('lerItemInventario', () => {
  it('separa nome e quantidade', () => {
    expect(lerItemInventario('Ponteiro de Cedro (8)').quantidade).toBe(8);
    expect(lerItemInventario('Espada (velha)').nome).toBe('Espada (velha)');
  });
});

describe('lerGuilda', () => {
  it('encontra a tabela pelos cabeçalhos', () => {
    const grade = montar({
      B2: 'Membros',
      C2: 'Cargo',
      F2: 'Inventário da Guilda',
      B3: 'Fifo',
      C3: 'Líder',
      F3: 'Peixes (5)',
      G3: 'Corda',
      B4: 'Móriu',
      F4: '?',
    });
    const g = lerGuilda('Guilda OP', grade);
    expect(g.nome).toBe('OP');
    expect(g.membros).toEqual([
      { nome: 'Fifo', cargo: 'Líder' },
      { nome: 'Móriu', cargo: null },
    ]);
    expect(g.inventario.map((i) => i.nome)).toEqual(['Peixes', 'Corda']);
    expect(g.avisos).toEqual([]);
  });

  it('avisa quando não acha a tabela', () => {
    expect(lerGuilda('Guilda X', []).avisos).toHaveLength(1);
  });
});

describe('prepararValor', () => {
  const { nivel, xp, aniversario, apelido } = CAMPOS_PRINCIPAL;

  it('converte e valida por tipo', () => {
    expect(prepararValor(nivel, ' 7 ')).toBe(7);
    expect(prepararValor(xp, '22 / 120')).toBe('22/120');
    expect(prepararValor(aniversario, '7/3')).toBe('07/03');
    expect(prepararValor(apelido, '  O \n Viajante ')).toBe('O Viajante');
  });

  it('mantém fórmulas como texto, sem interpretar', () => {
    expect(prepararValor(apelido, '=IMPORTXML("x")')).toBe('=IMPORTXML("x")');
  });

  it.each([
    [nivel, '7.5'],
    [nivel, '-1'],
    [xp, '22'],
    [aniversario, '31/13'],
    [apelido, '   '],
    [apelido, 'a'.repeat(501)],
  ])('recusa valor inválido %#', (pos, valor) => {
    expect(() => prepararValor(pos, valor)).toThrow(ErroEdicao);
  });
});

function apiFalsa(grades: Record<string, Grade> = {}) {
  const api = {
    listarAbas: vi.fn(() => Promise.resolve(['Base', 'Ravi', 'Ünä', 'Guilda OP'])),
    lerIntervalos: vi.fn((intervalos: readonly string[]) =>
      Promise.resolve(
        intervalos.map((i) => grades[i.split('!')[0]?.replace(/'/g, '') ?? ''] ?? []),
      ),
    ),
    escreverCelulas: vi.fn(() => Promise.resolve()),
    duplicarAba: vi.fn(() => Promise.resolve(77)),
    apagarAba: vi.fn(() => Promise.resolve()),
  } satisfies ApiPlanilha;
  return api;
}

describe('RepositorioFichas', () => {
  it('separa abas de personagem, modelo e guilda', async () => {
    const repo = new RepositorioFichas(apiFalsa());
    expect(await repo.listarPersonagens()).toEqual(['Ravi', 'Ünä']);
    expect(await repo.encontrarAba('una')).toBe('Ünä');
    expect(ehAbaPersonagem('base')).toBe(false);
  });

  it('usa o cache até uma edição', async () => {
    const api = apiFalsa({ Ravi: fichaExemplo });
    const repo = new RepositorioFichas(api);
    await repo.buscarFicha('ravi');
    await repo.buscarFicha('Ravi');
    expect(api.lerIntervalos).toHaveBeenCalledTimes(1);

    await repo.editarCampo('Ravi', 'apelido', 'Viajante', 'jogador');
    expect(api.escreverCelulas).toHaveBeenCalledWith([
      { intervalo: "'Ravi'!H1", valor: 'Viajante' },
    ]);
    await repo.buscarFicha('Ravi');
    expect(api.lerIntervalos).toHaveBeenCalledTimes(2);
  });

  it('respeita as permissões antes de escrever', async () => {
    const api = apiFalsa();
    const repo = new RepositorioFichas(api);
    await expect(repo.editarCampo('Ravi', 'nivel', '7', 'jogador')).rejects.toThrow(ErroEdicao);
    await expect(repo.editarCampo('Ravi', 'nome', 'Outro', 'mestre')).rejects.toThrow(ErroEdicao);
    await expect(repo.editarAtributo('Ravi', 'DEX', 'base', 5, 'jogador')).rejects.toThrow(
      ErroEdicao,
    );
    expect(api.escreverCelulas).not.toHaveBeenCalled();

    await repo.editarAtributo('Ravi', 'DEX', 'base', 5, 'mestre');
    expect(api.escreverCelulas).toHaveBeenCalledWith([{ intervalo: "'Ravi'!C20", valor: 5 }]);
  });

  it('recusa ficha inexistente', async () => {
    await expect(new RepositorioFichas(apiFalsa()).buscarFicha('Ninguém')).rejects.toThrow(
      'Não encontrei a ficha',
    );
  });
});

describe('CacheTemporario', () => {
  it('expira, agrupa chamadas e não guarda falhas', async () => {
    let agora = 0;
    const cache = new CacheTemporario<number>(100, () => agora);
    const carregar = vi.fn(() => Promise.resolve(1));
    await Promise.all([cache.obter('a', carregar), cache.obter('a', carregar)]);
    expect(carregar).toHaveBeenCalledTimes(1);
    agora = 150;
    await cache.obter('a', carregar);
    expect(carregar).toHaveBeenCalledTimes(2);

    await expect(cache.obter('b', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(await cache.obter('b', () => Promise.resolve(2))).toBe(2);
  });
});
