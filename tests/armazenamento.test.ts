import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRACOES, migrar, transacao } from '../src/storage/banco.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import { ErroVinculo } from '../src/storage/vinculos.ts';

const G = '100';
const MESTRE = '900';
let agora = 1_000;
let a: Armazenamento;

beforeEach(() => {
  agora = 1_000;
  a = abrirArmazenamento(':memory:', {
    agora: () => agora,
    memoria: { limite: 3, validadeMs: 500 },
  });
});
afterEach(() => {
  a.fechar();
});

describe('banco', () => {
  it('aplica as migrações uma vez só', () => {
    const db = new DatabaseSync(':memory:');
    expect(migrar(db)).toBe(MIGRACOES.length);
    expect(migrar(db)).toBe(MIGRACOES.length);
    db.close();
  });

  it('recusa banco mais novo que o código', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`PRAGMA user_version = ${MIGRACOES.length + 1}`);
    expect(() => migrar(db)).toThrow(/mais nova/);
    db.close();
  });

  it('desfaz a transação em caso de erro, inclusive aninhada', () => {
    expect(() =>
      transacao(a.db, () => {
        a.servidores.alterar(G, { planilhaId: 'x' });
        transacao(a.db, () => a.servidores.alterar(G, { cargoMestre: '1' }));
        throw new Error('falhou');
      }),
    ).toThrow('falhou');
    expect(a.servidores.obter(G)).toBeUndefined();
  });

  it('cria o arquivo e a pasta em disco', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'coalizao-'));
    try {
      const disco = abrirArmazenamento(join(pasta, 'sub', 'bot.db'));
      disco.servidores.alterar(G, { planilhaId: 'abc' });
      disco.fechar();
      const reaberto = abrirArmazenamento(join(pasta, 'sub', 'bot.db'));
      expect(reaberto.servidores.obter(G)?.planilhaId).toBe('abc');
      reaberto.fechar();
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});

describe('vínculos', () => {
  it('pedido pendente só vale depois da aprovação', () => {
    const v = a.vinculos.solicitar(G, 'u1', 'Ravi');
    expect(v.status).toBe('pendente');
    expect(a.vinculos.ativo(G, 'u1')).toBeUndefined();
    expect(a.vinculos.pendentes(G)).toHaveLength(1);

    const aprovado = a.vinculos.aprovar(G, 'u1', 'ravi', MESTRE);
    expect(aprovado).toMatchObject({ status: 'aprovado', ativo: true, aprovadoPor: MESTRE });
    expect(a.vinculos.pendentes(G)).toHaveLength(0);
    expect(a.vinculos.donoDe(G, 'RAVI')?.usuarioId).toBe('u1');
  });

  it('uma aba tem um único dono por servidor', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    expect(() => a.vinculos.solicitar(G, 'u2', 'Ravi')).toThrow(ErroVinculo);
    expect(() => a.vinculos.aprovar(G, 'u2', 'Ravi', MESTRE)).toThrow(ErroVinculo);
    // Outro servidor é independente.
    expect(a.vinculos.aprovar('200', 'u2', 'Ravi', MESTRE).status).toBe('aprovado');
  });

  it('aprovar descarta os pedidos concorrentes', () => {
    a.vinculos.solicitar(G, 'u1', 'Ravi');
    a.vinculos.solicitar(G, 'u2', 'Ravi');
    a.vinculos.aprovar(G, 'u2', 'Ravi', MESTRE);
    expect(a.vinculos.pendentes(G)).toEqual([]);
  });

  it('jogador com vários personagens troca o ativo', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    agora++;
    a.vinculos.aprovar(G, 'u1', 'Ling', MESTRE);
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ravi');
    a.vinculos.definirAtivo(G, 'u1', 'ling');
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ling');
    expect(a.vinculos.personagens(G, 'u1').map((v) => v.aba)).toEqual(['Ravi', 'Ling']);
    expect(() => a.vinculos.definirAtivo(G, 'u1', 'Lobo')).toThrow(ErroVinculo);
  });

  it('ao remover o ativo, outro personagem assume', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    agora++;
    a.vinculos.aprovar(G, 'u1', 'Ling', MESTRE);
    expect(a.vinculos.remover(G, 'u1', 'Ravi')).toBe(true);
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ling');
    expect(a.vinculos.remover(G, 'u1', 'Ravi')).toBe(false);
  });
});

describe('servidores', () => {
  it('altera só os campos informados e limpa com null', () => {
    a.servidores.alterar(G, { planilhaId: 'p', cargoMestre: 'm' });
    agora = 2_000;
    const c = a.servidores.alterar(G, { cargoMestre: null, provedorIa: 'anthropic' });
    expect(c).toMatchObject({
      planilhaId: 'p',
      cargoMestre: null,
      provedorIa: 'anthropic',
      atualizadoEm: 2_000,
    });
  });

  it('esquecer apaga todos os dados do servidor', () => {
    a.servidores.alterar(G, { planilhaId: 'p' });
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    a.memoria.adicionar(G, 'u1', 'usuario', 'oi');
    a.servidores.esquecer(G);
    expect(a.servidores.obter(G)).toBeUndefined();
    expect(a.vinculos.todos(G)).toEqual([]);
    expect(a.memoria.historico(G, 'u1')).toEqual([]);
  });
});

describe('iniciativas', () => {
  it('salva, lê, encerra e limpa', () => {
    const participantes = [{ nome: 'Ravi', bonus: 1, rolagem: 14, resultado: 15 }];
    a.iniciativas.salvar(G, 'c1', { participantes, turno: 0 });
    expect(a.iniciativas.obter(G, 'c1')?.participantes).toEqual(participantes);
    a.iniciativas.salvar(G, 'c1', { participantes, turno: 1 });
    expect(a.iniciativas.obter(G, 'c1')?.turno).toBe(1);
    expect(a.iniciativas.encerrar(G, 'c1')).toBe(true);
    expect(a.iniciativas.obter(G, 'c1')).toBeUndefined();

    a.iniciativas.salvar(G, 'c2', { participantes, turno: 0 });
    agora += 10_000;
    expect(a.iniciativas.limpar(5_000)).toBe(1);
  });
});

describe('memória do Oráculo', () => {
  it('guarda só as mais recentes e esquece as vencidas', () => {
    for (const t of ['1', '2', '3', '4']) a.memoria.adicionar(G, 'u1', 'usuario', t);
    expect(a.memoria.historico(G, 'u1').map((m) => m.texto)).toEqual(['2', '3', '4']);
    expect(a.memoria.historico(G, 'u2')).toEqual([]);
    agora += 600;
    expect(a.memoria.historico(G, 'u1')).toEqual([]);
    expect(a.memoria.limpar()).toBe(3);
  });
});

describe('auditoria', () => {
  it('registra e filtra por alvo', () => {
    a.auditoria.registrar({
      guildId: G,
      usuarioId: MESTRE,
      acao: 'ficha.editar',
      alvo: 'Ravi',
      detalhes: { campo: 'nivel', de: 5, para: 6 },
    });
    a.auditoria.registrar({ guildId: G, usuarioId: MESTRE, acao: 'vinculo.aprovar', alvo: 'Ling' });
    const ravi = a.auditoria.recentes(G, 10, 'Ravi');
    expect(ravi).toHaveLength(1);
    expect(ravi[0]?.detalhes).toEqual({ campo: 'nivel', de: 5, para: 6 });
    expect(a.auditoria.recentes(G).map((r) => r.acao)).toEqual(['vinculo.aprovar', 'ficha.editar']);
  });
});
