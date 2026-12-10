import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { Cofre, cifrar } from '../src/oraculo/cofre.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { Oraculo, SEGREDO_IA, segredoDe } from '../src/oraculo/index.ts';
import { ordenarProvedores, ProvedorCombinado } from '../src/oraculo/provedores/combinado.ts';
import {
  ErroProvedor,
  type NomeProvedor,
  type Pedido,
  type Provedor,
  type TipoErroProvedor,
} from '../src/oraculo/provedores/tipos.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';

const pedido: Pedido = {
  sistema: 's',
  mensagens: [{ papel: 'usuario', texto: 'oi' }],
  maxTokens: 10,
};

/** Provedor falso que responde ou falha com o tipo dado, e registra quem foi chamado. */
function falso(nome: NomeProvedor, chamados: string[], falha?: TipoErroProvedor): Provedor {
  return {
    nome,
    gerar: () => {
      chamados.push(nome);
      return falha
        ? Promise.reject(new ErroProvedor(falha))
        : Promise.resolve({ texto: `resposta ${nome}`, cortada: false, modelo: `m-${nome}` });
    },
    testar: () => Promise.resolve(),
  };
}

describe('ordem dos provedores', () => {
  const todos: NomeProvedor[] = ['azure', 'anthropic', 'google'];

  it('sem preferido, segue a ordem padrão só com os que têm chave', () => {
    expect(ordenarProvedores(todos, null, new Map(), 0)).toEqual(['google', 'anthropic', 'azure']);
    expect(ordenarProvedores(['azure', 'anthropic'], null, new Map(), 0)).toEqual([
      'anthropic',
      'azure',
    ]);
  });

  it('o preferido vai primeiro; um preferido sem chave é ignorado', () => {
    expect(ordenarProvedores(todos, 'azure', new Map(), 0)).toEqual([
      'azure',
      'google',
      'anthropic',
    ]);
    expect(ordenarProvedores(['google'], 'azure', new Map(), 0)).toEqual(['google']);
  });

  it('quem falhou há pouco vai para o fim, mesmo sendo o preferido', () => {
    const castigos = new Map<NomeProvedor, number>([['azure', 100]]);
    expect(ordenarProvedores(todos, 'azure', castigos, 50)).toEqual([
      'google',
      'anthropic',
      'azure',
    ]);
    expect(ordenarProvedores(todos, 'azure', castigos, 150)[0]).toBe('azure');
  });
});

describe('várias chaves', () => {
  it('passa para o próximo provedor quando um falha e castiga o que falhou', async () => {
    const chamados: string[] = [];
    const castigos = new Map<NomeProvedor, number>();
    const c = new ProvedorCombinado({
      provedores: [falso('google', chamados, 'cota'), falso('anthropic', chamados)],
      castigos,
      agora: () => 1000,
    });
    const r = await c.gerar(pedido);
    expect(r).toMatchObject({ texto: 'resposta anthropic', provedor: 'anthropic' });
    expect(chamados).toEqual(['google', 'anthropic']);
    expect(castigos.get('google')).toBeGreaterThan(1000);
  });

  it('uma recusa não é repassada a outro provedor', async () => {
    const chamados: string[] = [];
    const c = new ProvedorCombinado({
      provedores: [falso('google', chamados, 'recusado'), falso('anthropic', chamados)],
      castigos: new Map(),
    });
    await expect(c.gerar(pedido)).rejects.toMatchObject({ tipo: 'recusado' });
    expect(chamados).toEqual(['google']);
  });

  it('com uma chave só, devolve o erro dela; com várias, resume', async () => {
    const um = new ProvedorCombinado({
      provedores: [falso('google', [], 'chave-invalida')],
      castigos: new Map(),
    });
    await expect(um.gerar(pedido)).rejects.toMatchObject({ tipo: 'chave-invalida' });

    const dois = new ProvedorCombinado({
      provedores: [falso('google', [], 'cota'), falso('azure', [], 'cota')],
      castigos: new Map(),
    });
    await expect(dois.gerar(pedido)).rejects.toMatchObject({ tipo: 'cota' });
  });
});

describe('Oráculo com chaves de cada pessoa', () => {
  const U = 'jogadora';
  let a: Armazenamento;
  let oraculo: Oraculo;
  let cofre: Cofre;
  let mestra: Buffer;
  let criados: { nome: NomeProvedor; modelo: string | null; chave: string }[];

  beforeEach(() => {
    a = abrirArmazenamento(':memory:');
    mestra = randomBytes(32);
    cofre = new Cofre(a.db, mestra);
    criados = [];
    oraculo = new Oraculo({
      base: carregarConhecimento(),
      catalogo: carregarCatalogo(),
      dados: a,
      cofre,
      fabrica: (nome, cred, modelo) => {
        criados.push({ nome, modelo, chave: cred.chave });
        return falso(nome, []);
      },
    });
  });
  afterEach(() => {
    a.fechar();
  });

  /** Grava uma chave no formato antigo (uma por servidor), como o bot fazia antes. */
  function chaveAntiga(guildId: string, nome: string, chave: string, por: string) {
    a.db
      .prepare(
        `INSERT INTO segredos (guild_id, nome, cifrado, final, atualizado_por, atualizado_em)
         VALUES (?, ?, ?, ?, ?, 1)`,
      )
      .run(
        guildId,
        nome,
        cifrar(mestra, `${guildId}|${nome}`, JSON.stringify({ chave })),
        chave.slice(-4),
        por,
      );
  }

  it('funciona com uma, duas ou três chaves, cada uma com o próprio modelo', () => {
    expect(oraculo.provedorDo(U)).toBeNull();
    oraculo.guardarChave(U, 'azure', { chave: 'az-1111', endpoint: 'https://x', modelo: 'dep' });
    expect(oraculo.provedorDo(U)?.ordem).toEqual(['azure']);
    oraculo.guardarChave(U, 'google', { chave: 'gm-2222' });
    oraculo.guardarChave(U, 'anthropic', { chave: 'an-3333', modelo: 'claude-x' });
    expect(oraculo.provedorDo(U)?.ordem).toEqual(['google', 'anthropic', 'azure']);
    expect(criados.slice(-3).map(({ nome, modelo }) => ({ nome, modelo }))).toEqual([
      { nome: 'google', modelo: null },
      { nome: 'anthropic', modelo: 'claude-x' },
      { nome: 'azure', modelo: 'dep' },
    ]);
    expect(oraculo.chaves(U).map((c) => [c.provedor, c.resumo.final])).toEqual([
      ['google', '2222'],
      ['anthropic', '3333'],
      ['azure', '1111'],
    ]);
  });

  it('respeita o preferido e volta ao automático quando a chave dele sai', () => {
    oraculo.guardarChave(U, 'google', { chave: 'g' });
    oraculo.guardarChave(U, 'anthropic', { chave: 'a' });
    oraculo.definirPreferido(U, 'anthropic');
    expect(oraculo.ordem(U)).toEqual(['anthropic', 'google']);
    expect(oraculo.removerChave(U, 'anthropic')).toBe(true);
    expect(oraculo.preferido(U)).toBeNull();
    expect(a.preferenciasIa.obter(U)).toBeNull();
    expect(oraculo.ordem(U)).toEqual(['google']);
    expect(() => {
      oraculo.definirPreferido(U, 'azure');
    }).toThrow(/Cadastre a chave/);
  });

  it('remove todas as chaves de uma vez', () => {
    oraculo.guardarChave(U, 'google', { chave: 'g' });
    oraculo.guardarChave(U, 'azure', { chave: 'z', endpoint: 'https://x' });
    expect(oraculo.removerChave(U, 'todas')).toBe(true);
    expect(oraculo.provedorDo(U)).toBeNull();
    expect(oraculo.removerChave(U, 'todas')).toBe(false);
  });

  it('cada pessoa só vê, usa e apaga as próprias chaves', () => {
    oraculo.guardarChave('mestre', 'google', { chave: 'do-mestre' });
    oraculo.guardarChave(U, 'anthropic', { chave: 'da-jogadora' });
    oraculo.definirPreferido(U, 'anthropic');
    expect(oraculo.chaves('mestre').map((c) => c.provedor)).toEqual(['google']);
    expect(oraculo.chaves(U).map((c) => c.provedor)).toEqual(['anthropic']);
    expect(oraculo.preferido('mestre')).toBeNull();
    expect(oraculo.provedorDo('outra-pessoa')).toBeNull();
    expect(oraculo.removerChave('outra-pessoa', 'todas')).toBe(false);
    expect(oraculo.chaves('mestre')).toHaveLength(1);

    criados = [];
    oraculo.provedorDo(U);
    expect(criados.map((c) => c.chave)).toEqual(['da-jogadora']);
  });

  it('converte as chaves antigas dos servidores em chaves de quem as cadastrou', () => {
    const G = 'guild';
    chaveAntiga(G, segredoDe('google'), 'servidor-1111', 'mestre');
    chaveAntiga(G, SEGREDO_IA, 'antiga-9999', 'admin');
    a.servidores.alterar(G, { provedorIa: 'anthropic', modeloIa: 'claude-y' });

    expect(oraculo.converterChavesDeServidores()).toEqual({ convertidas: 2, descartadas: 0 });
    expect(oraculo.chaves('mestre').map((c) => [c.provedor, c.resumo.final])).toEqual([
      ['google', '1111'],
    ]);
    expect(oraculo.chaves('admin')).toMatchObject([
      { provedor: 'anthropic', modelo: 'claude-y', resumo: { final: '9999' } },
    ]);
    expect(oraculo.preferido('admin')).toBe('anthropic');
    expect(oraculo.preferido('mestre')).toBeNull();
    // Nada fica no servidor: ninguém mais pergunta com a chave de outro.
    expect(cofre.legados()).toEqual([]);
    expect(a.servidores.obter(G)).toMatchObject({ provedorIa: null, modeloIa: null });
    expect(oraculo.provedorDo('qualquer-jogador')).toBeNull();
    expect(oraculo.converterChavesDeServidores()).toEqual({ convertidas: 0, descartadas: 0 });
  });

  it('na conversão, a chave própria vence a do servidor e a ilegível é descartada', () => {
    oraculo.guardarChave('mestre', 'google', { chave: 'minha-0000' });
    chaveAntiga('g1', segredoDe('google'), 'servidor-1111', 'mestre');
    a.db
      .prepare(
        `INSERT INTO segredos (guild_id, nome, cifrado, final, atualizado_por, atualizado_em)
         VALUES ('g2', 'ia.azure', ?, 'xxxx', 'outro', 1)`,
      )
      .run(Buffer.from([1, 2, 3]));
    expect(oraculo.converterChavesDeServidores()).toEqual({ convertidas: 0, descartadas: 2 });
    expect(oraculo.credencialDe('mestre', 'google')?.chave).toBe('minha-0000');
    expect(oraculo.chaves('outro')).toEqual([]);
    expect(cofre.legados()).toEqual([]);
  });
});
