import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { Cofre } from '../src/oraculo/cofre.ts';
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

describe('Oráculo com chaves por provedor', () => {
  const G = 'guild';
  let a: Armazenamento;
  let oraculo: Oraculo;
  let cofre: Cofre;
  let criados: { nome: NomeProvedor; modelo: string | null }[];

  beforeEach(() => {
    a = abrirArmazenamento(':memory:');
    cofre = new Cofre(a.db, randomBytes(32));
    criados = [];
    oraculo = new Oraculo({
      base: carregarConhecimento(),
      catalogo: carregarCatalogo(),
      dados: a,
      cofre,
      fabrica: (nome, _cred, modelo) => {
        criados.push({ nome, modelo });
        return falso(nome, []);
      },
    });
  });
  afterEach(() => {
    a.fechar();
  });

  it('funciona com uma, duas ou três chaves, cada uma com o próprio modelo', () => {
    expect(oraculo.provedorDo(G)).toBeNull();
    oraculo.guardarChave(
      G,
      'azure',
      { chave: 'az-1111', endpoint: 'https://x', modelo: 'dep' },
      'u',
    );
    expect(oraculo.provedorDo(G)?.ordem).toEqual(['azure']);
    oraculo.guardarChave(G, 'google', { chave: 'gm-2222' }, 'u');
    oraculo.guardarChave(G, 'anthropic', { chave: 'an-3333', modelo: 'claude-x' }, 'u');
    expect(oraculo.provedorDo(G)?.ordem).toEqual(['google', 'anthropic', 'azure']);
    expect(criados.slice(-3)).toEqual([
      { nome: 'google', modelo: null },
      { nome: 'anthropic', modelo: 'claude-x' },
      { nome: 'azure', modelo: 'dep' },
    ]);
    expect(oraculo.chaves(G).map((c) => [c.provedor, c.resumo.final])).toEqual([
      ['google', '2222'],
      ['anthropic', '3333'],
      ['azure', '1111'],
    ]);
  });

  it('respeita o preferido e volta ao automático quando a chave dele sai', () => {
    oraculo.guardarChave(G, 'google', { chave: 'g' }, 'u');
    oraculo.guardarChave(G, 'anthropic', { chave: 'a' }, 'u');
    oraculo.definirPreferido(G, 'anthropic');
    expect(oraculo.ordem(G)).toEqual(['anthropic', 'google']);
    expect(oraculo.removerChave(G, 'anthropic')).toBe(true);
    expect(oraculo.preferido(G)).toBeNull();
    expect(oraculo.ordem(G)).toEqual(['google']);
    expect(() => {
      oraculo.definirPreferido(G, 'azure');
    }).toThrow(/Cadastre a chave/);
  });

  it('remove todas as chaves de uma vez', () => {
    oraculo.guardarChave(G, 'google', { chave: 'g' }, 'u');
    oraculo.guardarChave(G, 'azure', { chave: 'z', endpoint: 'https://x' }, 'u');
    expect(oraculo.removerChave(G, 'todas')).toBe(true);
    expect(oraculo.provedorDo(G)).toBeNull();
    expect(oraculo.removerChave(G, 'todas')).toBe(false);
  });

  it('converte a chave única do formato antigo, mantendo provedor e modelo', () => {
    cofre.guardar(G, SEGREDO_IA, { chave: 'antiga-9999' }, 'admin');
    a.servidores.alterar(G, { provedorIa: 'anthropic', modeloIa: 'claude-y' });
    expect(oraculo.chaves(G)).toMatchObject([
      {
        provedor: 'anthropic',
        modelo: 'claude-y',
        resumo: { final: '9999', atualizadoPor: 'admin' },
      },
    ]);
    expect(cofre.resumo(G, SEGREDO_IA)).toBeNull();
    expect(cofre.ler(G, segredoDe('anthropic'))?.chave).toBe('antiga-9999');
    expect(oraculo.preferido(G)).toBe('anthropic');
    expect(a.servidores.obter(G)?.modeloIa).toBeNull();
  });

  it('as chaves de um servidor não aparecem em outro', () => {
    oraculo.guardarChave(G, 'google', { chave: 'g' }, 'u');
    expect(oraculo.chaves('outro')).toEqual([]);
    expect(oraculo.provedorDo('outro')).toBeNull();
  });
});
