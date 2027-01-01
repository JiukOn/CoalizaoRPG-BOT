import Anthropic from '@anthropic-ai/sdk';
import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { aguardar, type Interacao } from '../src/bot/comando.ts';
import { criarPrevia } from '../src/bot/comandos/oraculo.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { Cofre } from '../src/oraculo/cofre.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { Oraculo } from '../src/oraculo/index.ts';
import { ProvedorAnthropic } from '../src/oraculo/provedores/anthropic.ts';
import { ProvedorAzure } from '../src/oraculo/provedores/azure.ts';
import { ProvedorGoogle } from '../src/oraculo/provedores/google.ts';
import { ProvedorAutomatico } from '../src/oraculo/provedores/seletor.ts';
import type { ModeloListado, Pedido, Provedor } from '../src/oraculo/provedores/tipos.ts';
import { CacheTemporario } from '../src/sheets/cache.ts';
import { ErroPlanilha, type ApiPlanilha } from '../src/sheets/cliente.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import { abrirArmazenamento } from '../src/storage/index.ts';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pedido(recebidos: string[]): Pedido {
  return {
    sistema: 's',
    mensagens: [{ papel: 'usuario', texto: 'oi' }],
    maxTokens: 100,
    aoReceber: (t) => recebidos.push(t),
  };
}

function eventos(lista: unknown[], quebra = '\r\n'): Response {
  const bytes = new TextEncoder().encode(
    lista
      .map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}${quebra.repeat(2)}`)
      .join(''),
  );
  const corpo = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
      c.close();
    },
  });
  return new Response(corpo, { headers: { 'content-type': 'text/event-stream' } });
}

const buscarCom = (...respostas: Response[]) =>
  vi.fn(() => Promise.resolve(respostas.shift() ?? new Response('{}', { status: 500 })));

describe('resposta transmitida', () => {
  it('Gemini: entrega o texto aos poucos, sem o raciocínio', async () => {
    const parte = (parts: unknown[], extra = {}) => ({
      candidates: [{ content: { parts }, ...extra }],
    });
    const buscar = buscarCom(
      eventos([
        parte([{ text: 'pensando', thought: true }]),
        parte([{ text: 'Olá, Mó' }]),
        parte([{ text: 'rio' }]),
        {
          ...parte([{ text: '!' }], { finishReason: 'MAX_TOKENS' }),
          modelVersion: 'gemini-x',
          usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2, thoughtsTokenCount: 3 },
        },
      ]),
    );
    const recebidos: string[] = [];
    const r = await new ProvedorGoogle('K', 'gemini-x', buscar).gerar(pedido(recebidos));
    expect(recebidos).toEqual(['Olá, Mó', 'Olá, Mório', 'Olá, Mório!']);
    expect(r).toEqual({
      texto: 'Olá, Mório!',
      cortada: true,
      modelo: 'gemini-x',
      uso: { entrada: 7, cache: 0, saida: 5 },
    });
    expect(String((buscar.mock.calls as unknown[][])[0]?.[0])).toContain(
      ':streamGenerateContent?alt=sse',
    );
  });

  it('Gemini: erro no meio da transmissão e bloqueio continuam classificados', async () => {
    const erro = buscarCom(eventos([{ error: { code: 503, message: 'overloaded' } }]));
    await expect(new ProvedorGoogle('K', 'm', erro).gerar(pedido([]))).rejects.toMatchObject({
      tipo: 'sobrecarregado',
    });
    const bloqueio = buscarCom(eventos([{ promptFeedback: { blockReason: 'SAFETY' } }]));
    await expect(new ProvedorGoogle('K', 'm', bloqueio).gerar(pedido([]))).rejects.toMatchObject({
      tipo: 'recusado',
    });
  });

  it('Azure: junta os pedaços e o uso', async () => {
    const buscar = buscarCom(
      eventos([
        { choices: [], prompt_filter_results: [] },
        { model: 'gpt', choices: [{ delta: { role: 'assistant', content: '' } }], usage: null },
        { model: 'gpt', choices: [{ delta: { content: 'Olá' } }] },
        { model: 'gpt', choices: [{ delta: { content: ' você' } }] },
        { model: 'gpt', choices: [{ delta: {}, finish_reason: 'stop' }] },
        { model: 'gpt', choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } },
        '[DONE]',
      ]),
    );
    const recebidos: string[] = [];
    const r = await new ProvedorAzure('K', 'https://a.openai.azure.com', 'dep', buscar).gerar(
      pedido(recebidos),
    );
    expect(recebidos).toEqual(['Olá', 'Olá você']);
    expect(r).toEqual({
      texto: 'Olá você',
      cortada: false,
      modelo: 'gpt',
      uso: { entrada: 5, cache: 0, saida: 2 },
    });
  });

  it('Azure: deployment que não transmite responde do jeito antigo, sem insistir', async () => {
    const recusa = Response.json({ error: { message: 'stream not supported' } }, { status: 400 });
    const inteira = () => Response.json({ choices: [{ message: { content: 'ok' } }] });
    const buscar = buscarCom(recusa, inteira(), inteira());
    const p = new ProvedorAzure('K', 'https://b.openai.azure.com', 'dep', buscar);
    expect((await p.gerar(pedido([]))).texto).toBe('ok');
    expect((await p.gerar(pedido([]))).texto).toBe('ok');
    expect(buscar).toHaveBeenCalledTimes(3);
  });

  it('Claude: junta os pedaços e o uso', async () => {
    const lista = [
      {
        type: 'message_start',
        message: {
          id: 'm',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Olá' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: ' você' } },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: 5 },
      },
      { type: 'message_stop' },
    ];
    const sse = lista.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    const buscar = buscarCom(
      new Response(sse, { headers: { 'content-type': 'text/event-stream' } }),
    );
    const cliente = new Anthropic({ apiKey: 'K', fetch: buscar, maxRetries: 0 });
    const recebidos: string[] = [];
    const r = await new ProvedorAnthropic('K', 'claude-haiku-5-5', cliente).gerar(
      pedido(recebidos),
    );
    expect(recebidos).toEqual(['Olá', 'Olá você']);
    expect(r).toEqual({
      texto: 'Olá você',
      cortada: false,
      modelo: 'claude-haiku-5-5',
      uso: { entrada: 100, cache: 90, saida: 5 },
    });
  });

  it('nenhum código interno aparece no texto parcial', async () => {
    const dados = abrirArmazenamento(':memory:');
    const o = new Oraculo({
      base: carregarConhecimento(),
      catalogo: carregarCatalogo(),
      dados,
      cofre: new Cofre(dados.db, randomBytes(32)),
      fabrica: (nome) => ({
        nome,
        testar: () => Promise.resolve(),
        gerar: (p) => {
          const texto = 'Foi na guerra (H090), depois.';
          for (let n = 1; n <= texto.length; n++) p.aoReceber?.(texto.slice(0, n));
          return Promise.resolve({ texto, cortada: false, modelo: 'm' });
        },
      }),
    });
    o.guardarChave('u', 'google', { chave: 'k' });
    const parciais: string[] = [];
    const r = await o.perguntar({
      guildId: 'g',
      usuarioId: 'u',
      texto: 'oi',
      acesso: 'publico',
      aoReceber: (t) => parciais.push(t),
    });
    expect(parciais.filter((t) => /H\d/.test(t))).toEqual([]);
    expect(parciais.at(-1)).toBe(r.texto);
    dados.fechar();
  });
});

function automatico(
  gerar: Provedor['gerar'],
  o: { listar?: () => Promise<ModeloListado[]>; agora?: () => number } = {},
) {
  return new ProvedorAutomatico({
    nome: 'google',
    listar:
      o.listar ?? (() => Promise.resolve([{ id: 'gemini-3-flash', modelo: 'gemini-3-flash' }])),
    criar: () => ({ nome: 'google', testar: () => Promise.resolve(), gerar }),
    modeloFixo: null,
    opcoes: { tentativas: 1, tempoPorTentativaMs: 80, tempoSemTextoNovoMs: 80 },
    ...(o.agora ? { agora: o.agora } : {}),
  });
}

describe('tempo limite e lista de modelos', () => {
  const escrever =
    (pedacos: number): Provedor['gerar'] =>
    async (p) => {
      for (let n = 1; n <= pedacos; n++) {
        await esperar(40);
        p.sinal?.throwIfAborted();
        p.aoReceber?.('a'.repeat(n));
      }
      return { texto: 'fim', cortada: false, modelo: 'm' };
    };

  it('não corta uma resposta longa que ainda está sendo escrita', async () => {
    expect((await automatico(escrever(6)).gerar(pedido([]))).texto).toBe('fim');
  });

  it('corta quando o texto para de chegar', async () => {
    const p = automatico(async (x) => {
      x.aoReceber?.('a');
      await esperar(200);
      x.sinal?.throwIfAborted();
      return { texto: 'fim', cortada: false, modelo: 'm' };
    });
    await expect(p.gerar(pedido([]))).rejects.toMatchObject({ tipo: 'tempo-esgotado' });
  });

  it('busca a lista uma vez só e não espera para renovar a vencida', async () => {
    let agora = 0;
    let trava = false;
    const listar = vi.fn(() =>
      trava
        ? new Promise<ModeloListado[]>(() => undefined)
        : Promise.resolve([{ id: 'gemini-3-flash', modelo: 'gemini-3-flash' }]),
    );
    const p = automatico(escrever(0), { listar, agora: () => agora });
    await Promise.all([p.modelosDisponiveis(), p.modelosDisponiveis()]);
    expect(listar).toHaveBeenCalledTimes(1);
    agora = 7 * 60 * 60_000;
    trava = true;
    expect(await p.modelosDisponiveis()).toEqual(['gemini-3-flash']);
    expect(listar).toHaveBeenCalledTimes(2);
  });
});

describe('planilha sem espera repetida', () => {
  it('devolve o valor vencido enquanto busca o novo', async () => {
    let agora = 0;
    let n = 0;
    const cache = new CacheTemporario<number>(100, () => agora, 1000);
    const carregar = () => Promise.resolve(++n);
    expect(await cache.obter('a', carregar)).toBe(1);
    agora = 150;
    expect(await cache.obter('a', carregar)).toBe(1);
    await esperar(0);
    expect(await cache.obter('a', carregar)).toBe(2);
    agora = 5000;
    expect(await cache.obter('a', carregar)).toBe(3);
  });

  it('se a renovação falhar, segue com o valor antigo e tenta de novo', async () => {
    let agora = 0;
    const cache = new CacheTemporario<number>(100, () => agora, 1000);
    await cache.obter('a', () => Promise.resolve(1));
    agora = 150;
    expect(await cache.obter('a', () => Promise.reject(new Error('x')))).toBe(1);
    await esperar(0);
    expect(await cache.obter('a', () => Promise.resolve(2))).toBe(1);
    await esperar(0);
    expect(await cache.obter('a', () => Promise.resolve(3))).toBe(2);
  });

  function planilha(abas: string[]) {
    let agora = 0;
    const listarAbas = vi.fn(() => Promise.resolve([...abas]));
    const api = {
      listarAbas,
      lerIntervalos: vi.fn(([i]: readonly string[]) =>
        abas.some((a) => i?.includes(a))
          ? Promise.resolve([[]])
          : Promise.reject(new ErroPlanilha('invalido', 'x', 400)),
      ),
      escreverCelulas: vi.fn(() => Promise.resolve()),
    } as unknown as ApiPlanilha;
    return {
      listarAbas,
      repo: new RepositorioFichas(api, { ttlFichaMs: 0, agora: () => agora }),
      passar: (ms: number) => (agora += ms),
    };
  }

  it('acha na hora uma aba criada direto na planilha', async () => {
    const abas = ['Base', 'Ravi'];
    const { repo, passar } = planilha(abas);
    await repo.aquecer();
    abas.push('Nova');
    passar(60_000);
    expect(await repo.encontrarAba('nova')).toBe('Nova');
  });

  it('aba apagada: explica que a ficha não existe', async () => {
    const abas = ['Base', 'Ravi'];
    const { repo, passar } = planilha(abas);
    await repo.aquecer();
    abas.pop();
    passar(60 * 60_000);
    await expect(repo.buscarFicha('Ravi')).rejects.toMatchObject({ tipo: 'nao-encontrada' });
  });

  it('antes de escrever, confere a lista de abas se ela estiver vencida', async () => {
    const { repo, listarAbas, passar } = planilha(['Base', 'Ravi']);
    await repo.aquecer();
    passar(60 * 60_000);
    await repo.editarCampo('Ravi', 'apelido', 'X', 'jogador');
    expect(listarAbas).toHaveBeenCalledTimes(2);
  });
});

describe('respostas no Discord', () => {
  it('só adia a resposta quando a busca demora', async () => {
    const deferReply = vi.fn(() => Promise.resolve());
    const i = { isButton: () => false, deferReply } as unknown as Interacao;
    expect(await aguardar(i, Promise.resolve(1))).toBe(1);
    await expect(aguardar(i, Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(deferReply).not.toHaveBeenCalled();
    expect(
      await aguardar(
        i,
        esperar(120).then(() => 2),
      ),
    ).toBe(2);
    expect(deferReply).toHaveBeenCalledTimes(1);
  });

  it('a prévia agrupa as edições e nunca passa por cima da resposta final', async () => {
    const enviados: string[] = [];
    const previa = criarPrevia(async (t) => {
      await esperar(20);
      enviados.push(t);
    }, 30);
    for (const t of ['a', 'ab', 'abc']) previa.mostrar(t);
    await vi.waitFor(() => {
      expect(enviados).toEqual(['a', 'abc']);
    });
    await esperar(120);
    previa.mostrar('abcd');
    await previa.encerrar();
    expect(enviados).toEqual(['a', 'abc', 'abcd']);
    previa.mostrar('abcde');
    await esperar(60);
    expect(enviados).toHaveLength(3);
  });

  it('uma edição recusada pelo Discord não derruba a resposta', async () => {
    const previa = criarPrevia(() => Promise.reject(new Error('x')), 1);
    previa.mostrar('a');
    await expect(previa.encerrar()).resolves.toBeUndefined();
  });
});
