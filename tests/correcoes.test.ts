import { MessageFlags, MessageFlagsBitField } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comando } from '../src/bot/comando.ts';
import { listaCmd } from '../src/bot/comandos/catalogo.ts';
import { iniciativaCmd } from '../src/bot/comandos/iniciativa.ts';
import { oraculoCmd, partirResposta } from '../src/bot/comandos/oraculo.ts';
import { guildaCmd, personagemCmd } from '../src/bot/comandos/vinculos.ts';
import { criarRoteador } from '../src/bot/roteador.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { BaseConhecimento } from '../src/oraculo/conhecimento.ts';
import {
  especialistaCatalogo,
  especialistaCronista,
  especialistaPersonagens,
} from '../src/oraculo/especialistas.ts';
import { Oraculo } from '../src/oraculo/index.ts';
import { planejar } from '../src/oraculo/orquestrador.ts';
import { criarProvedor, MemoriaModelos } from '../src/oraculo/provedores/index.ts';
import { erroPorStatus, type Pedido } from '../src/oraculo/provedores/tipos.ts';
import { ErroPlanilha, type ApiPlanilha } from '../src/sheets/cliente.ts';
import { lerFicha } from '../src/sheets/parser.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';

const catalogo = carregarCatalogo();
const G = 'g1';
const CANAL = 'c1';

type Opcoes = Record<string, string | number | boolean | null>;

interface Resposta {
  content?: string;
  embeds?: { toJSON(): { title?: string; description?: string; footer?: { text: string } } }[];
}

function chamar(cmd: Comando, sub: string, opcoes: Opcoes, s: Servicos, mestre = true) {
  const respostas: Resposta[] = [];
  const guardar = (r: Resposta) => {
    respostas.push(r);
    return Promise.resolve();
  };
  const i = {
    guildId: G,
    channelId: CANAL,
    user: { id: 'u1' },
    member: {
      displayName: 'Dana',
      permissions: { has: () => mestre },
      roles: { cache: new Map() },
    },
    options: {
      getSubcommand: () => sub,
      getString: (n: string) => opcoes[n] ?? null,
      getInteger: (n: string) => opcoes[n] ?? null,
      getBoolean: (n: string) => opcoes[n] ?? null,
      getAttachment: () => null,
      getFocused: () => opcoes.foco ?? '',
    },
    deferred: false,
    replied: false,
    deferReply() {
      this.deferred = true;
      return Promise.resolve();
    },
    reply: guardar,
    editReply: guardar,
    followUp: guardar,
    respond: guardar,
  };
  return {
    respostas,
    executar: () => cmd.executar(i as never, s),
    completar: () => cmd.autocompletar?.(i as never, s),
  };
}

let dados: Armazenamento;
beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
});
afterEach(() => {
  dados.fechar();
  vi.unstubAllGlobals();
});

function servicos(extra: Record<string, unknown> = {}): Servicos {
  return {
    dados,
    mesasVtt: { doCanal: () => undefined },
    catalogo,
    env: { DISCORD_GUILD_ID: G },
    ...extra,
  } as unknown as Servicos;
}

const p = (nome: string, resultado: number) => ({ nome, bonus: 0, rolagem: resultado, resultado });

describe('/iniciativa', () => {
  const s = () => servicos();
  const estado = () => {
    const e = dados.iniciativas.obter(G, CANAL);
    if (!e) throw new Error('sem combate');
    return e;
  };

  it('antes da primeira passagem de vez, quem tirou mais começa', async () => {
    await chamar(iniciativaCmd, 'iniciar', { inimigos: 'Lobo +0' }, s()).executar();
    const c = chamar(iniciativaCmd, 'adicionar', { participantes: 'Ravi +90' }, s());
    await c.executar();
    expect(c.respostas[0]?.embeds?.[0]?.toJSON().footer?.text).toBe('Vez de Ravi');
    const n = chamar(iniciativaCmd, 'proximo', {}, s());
    await n.executar();
    expect(n.respostas[0]?.embeds?.[0]?.toJSON().footer?.text).toBe('Vez de Lobo');
  });

  it('com o combate em andamento, quem entra não muda de quem é a vez', async () => {
    dados.iniciativas.salvar(G, CANAL, { participantes: [p('Lobo', 15), p('Orc', 5)], turno: 1 });
    await chamar(iniciativaCmd, 'adicionar', { participantes: 'Ravi +90' }, s()).executar();
    expect(estado().participantes[estado().turno]?.nome).toBe('Orc');
  });

  it('inimigos com o mesmo nome ficam todos na ordem', async () => {
    await chamar(iniciativaCmd, 'iniciar', { inimigos: 'Lobo, Lobo' }, s()).executar();
    await chamar(iniciativaCmd, 'adicionar', { participantes: 'lobo +2' }, s()).executar();
    const nomes = estado().participantes.map((x) => x.nome);
    expect(nomes.sort()).toEqual(['Lobo', 'Lobo 2', 'lobo 3']);
  });

  it('remove pelo nome sem diferenciar acento', async () => {
    dados.iniciativas.salvar(G, CANAL, { participantes: [p('Mório', 15), p('Orc', 5)], turno: 0 });
    await chamar(iniciativaCmd, 'remover', { nome: 'morio' }, s()).executar();
    expect(estado().participantes.map((x) => x.nome)).toEqual(['Orc']);
  });
});

describe('comandos de consulta e personagem', () => {
  const api = {
    listarAbas: () => Promise.resolve(['Base', 'Mório', 'Guilda Polaris']),
    lerIntervalos: () =>
      Promise.resolve([
        [
          ['Membros', 'Cargo'],
          ['Ravi', 'Líder'],
        ],
      ]),
  } as unknown as ApiPlanilha;
  const repo = new RepositorioFichas(api);

  it('/lista mostra o nome da habilidade da classe em negrito', async () => {
    const classe = catalogo.classesIniciais.todos[0]?.classe ?? '';
    const c = chamar(listaCmd, '', { categoria: 'classes', nome: classe }, servicos());
    await c.executar();
    expect(c.respostas[0]?.embeds?.[0]?.toJSON().description).toMatch(/^\*\*[^*]+:\*\* /);
  });

  it('/guilda aceita o nome como o bot mostra e explica quando não acha', async () => {
    const s = servicos({ fichas: () => repo });
    const c = chamar(guildaCmd, '', { nome: 'polaris' }, s);
    await c.executar();
    expect(c.respostas[0]?.embeds?.[0]?.toJSON().title).toContain('Polaris');
    await expect(chamar(guildaCmd, '', { nome: 'Nada' }, s).executar()).rejects.toThrow(
      'Não encontrei a guilda "Nada"',
    );
  });

  it('sugestões de personagem ignoram acento', async () => {
    const c = chamar(personagemCmd, 'pedir', { foco: 'morio' }, servicos({ fichas: () => repo }));
    await c.completar();
    expect(c.respostas[0]).toEqual([{ name: 'Mório', value: 'Mório' }]);
  });

  it('/personagem sair registra no histórico o nome da ficha', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Mório', 'm');
    await chamar(personagemCmd, 'sair', { personagem: 'morio' }, servicos()).executar();
    expect(dados.auditoria.recentes(G, 5, 'Mório').map((r) => r.acao)).toEqual(['vinculo.sair']);
  });
});

describe('erro ao clicar num botão', () => {
  async function clicar(efemera: boolean) {
    const editReply = vi.fn(() => Promise.resolve());
    const followUp = vi.fn(() => Promise.resolve());
    const i = {
      inCachedGuild: () => true,
      isAutocomplete: () => false,
      isChatInputCommand: () => false,
      isButton: () => true,
      isModalSubmit: () => false,
      user: { id: 'u1' },
      guildId: G,
      customId: 'x|1',
      message: { flags: new MessageFlagsBitField(efemera ? MessageFlags.Ephemeral : 0) },
      deferred: true,
      replied: false,
      editReply,
      followUp,
    };
    const cmd = {
      dados: { name: 'x', description: 'x' },
      executar: () => Promise.resolve(),
      botoes: {
        prefixo: 'x',
        executar: () => Promise.reject(new ErroPlanilha('indisponivel', 'fora do ar')),
      },
    } as Comando;
    const log = { debug: vi.fn(), error: vi.fn(), warn: vi.fn(), info: vi.fn() };
    await criarRoteador([cmd], servicos({ log })).tratar(i as never);
    return { editReply, followUp };
  }

  it('não apaga a ficha pública: o aviso vai só para quem clicou', async () => {
    const r = await clicar(false);
    expect(r.editReply).not.toHaveBeenCalled();
    expect(r.followUp).toHaveBeenCalledWith(
      expect.objectContaining({ flags: MessageFlags.Ephemeral }),
    );
  });

  it('numa mensagem privada, o aviso continua no lugar dela', async () => {
    const r = await clicar(true);
    expect(r.editReply).toHaveBeenCalled();
    expect(r.followUp).not.toHaveBeenCalled();
  });
});

describe('Oráculo: respostas longas', () => {
  it('uma lista enorme continua com um item por linha', () => {
    const linhas = Array.from({ length: 80 }, (_, k) => `- Item ${k}: ${'texto '.repeat(12)}fim.`);
    const partes = partirResposta(linhas.join('\n'));
    expect(partes.length).toBeGreaterThan(1);
    expect(partes.every((x) => x.length <= 3900)).toBe(true);
    expect(partes.join('\n').split('\n')).toEqual(linhas);
  });
});

describe('Oráculo: chave do Gemini', () => {
  const recusa = { error: { message: 'API key not valid. Please pass a valid API key.' } };
  const responder = (status: number, corpo: unknown) =>
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(corpo), { status })));
  const provedor = () =>
    criarProvedor('google', { chave: 'x' }, null, { memoria: new MemoriaModelos() });

  it('o erro 400 de chave inválida é reconhecido', () => {
    expect(erroPorStatus(400, recusa.error.message).tipo).toBe('chave-invalida');
    expect(erroPorStatus(400, 'Invalid value at contents').tipo).toBe('invalido');
  });

  it('uma chave errada não passa no teste', async () => {
    responder(400, recusa);
    await expect(provedor().testar()).rejects.toMatchObject({ tipo: 'chave-invalida' });
  });

  it('sem conseguir listar os modelos, a chave não é dada como testada', async () => {
    responder(500, {});
    await expect(provedor().testar()).rejects.toMatchObject({ tipo: 'indisponivel' });
  });
});

describe('Oráculo: plano da pergunta', () => {
  const base = new BaseConhecimento('p', []);
  const plano = (pergunta: string) =>
    planejar(base, { pergunta, acesso: 'publico', historico: [] });

  it.each([
    'Quanto XP falta para o próximo nível?',
    'Qual o resultado do teste se eu tirar 1?',
    'Preciso rolar antes de atacar?',
    'Quais são os atributos?',
    'Como funcionam as auras?',
  ])('"%s" é só de regras', (q) => {
    expect(plano(q)).toMatchObject({ foco: 'regras', direcao: null });
  });

  it('perguntas de história continuam com direção', () => {
    expect(plano('O que aconteceu depois da guerra?')).toMatchObject({
      foco: 'historia',
      direcao: 'depois',
    });
    expect(plano('E depois do ataque à base rebelde?').direcao).toBe('depois');
  });
});

describe('Oráculo: especialistas', () => {
  const evento = (id: string, titulo: string, acesso: 'publico' | 'mestre') => ({
    nome: `${id}.md`,
    acesso,
    conteudo: `---\nid: ${id}\ntitulo: ${titulo}\npersonagens: Ravi (luta)\n---\nTexto de ${titulo}.`,
  });
  const base = new BaseConhecimento('p', [
    evento('H010', 'Chegada', 'publico'),
    evento('H020', 'Segredo', 'mestre'),
    evento('H030', 'Batalha', 'publico'),
  ]);

  it('a numeração do jogador não denuncia eventos secretos e marca o momento atual', async () => {
    const plano = planejar(base, {
      pergunta: 'Onde o Ravi está agora?',
      acesso: 'publico',
      historico: [],
    });
    const cronista = await especialistaCronista.executar(plano, { base, catalogo });
    expect(cronista?.conteudo).toContain('2º de 2, o momento atual da campanha');
    const quem = await especialistaPersonagens.executar(plano, { base, catalogo });
    expect(quem?.conteudo).toContain('Batalha (2º de 2)');
  });

  it('o item perguntado entra no catálogo mesmo com uma ficha cheia', async () => {
    const item = catalogo.itens.todos.at(-1)?.nome ?? '';
    const ficha = lerFicha('Ravi', []);
    ficha.habilidades = catalogo.habilidades.todos.map((h) => h.nome);
    const plano = planejar(base, {
      pergunta: `O que faz ${item}?`,
      acesso: 'publico',
      historico: [],
      ficha,
    });
    const r = await especialistaCatalogo.executar(plano, { base, catalogo });
    expect(r?.conteudo).toContain(`"${item}"`);
  });

  it('só reconhece nomes inteiros do catálogo, no singular ou no plural', async () => {
    const buscar = (pergunta: string) =>
      especialistaCatalogo.executar(
        planejar(base, { pergunta, acesso: 'publico', historico: [] }),
        { base, catalogo },
      );
    expect(await buscar('Como funciona a marcação do mapa?')).toBeNull();
    expect((await buscar('Para que servem as pedras?'))?.conteudo).toContain('"Pedra"');
  });
});

describe('Oráculo: mestre e ficha', () => {
  function oraculo(pedidos: Pedido[]) {
    const cofre = { ler: () => ({ chave: 'k' }), resumo: () => null };
    return new Oraculo({
      base: new BaseConhecimento('p', []),
      catalogo,
      dados,
      cofre: cofre as never,
      limites: { esperaMs: 0, porDia: 99, maxTokens: 500 },
      fabrica: (nome) => ({
        nome,
        testar: () => Promise.resolve(),
        gerar: (x) => {
          pedidos.push(x);
          return Promise.resolve({ texto: 'SEGREDO', cortada: false, modelo: 'm' });
        },
      }),
    });
  }

  it('ao assumir um personagem, a conversa secreta do mestre não vai junto', async () => {
    const pedidos: Pedido[] = [];
    const o = oraculo(pedidos);
    const q = { guildId: G, usuarioId: 'u1', texto: 'quem é o vilão?' };
    await o.perguntar({ ...q, acesso: 'mestre' });
    await o.perguntar({ ...q, acesso: 'publico' });
    await o.perguntar({ ...q, acesso: 'mestre' });
    expect(pedidos.map((x) => x.mensagens.length)).toEqual([1, 1, 3]);
    await chamar(oraculoCmd, 'esquecer', {}, servicos({ oraculo: o })).executar();
    await o.perguntar({ ...q, acesso: 'mestre' });
    await o.perguntar({ ...q, acesso: 'publico' });
    expect(pedidos.slice(3).map((x) => x.mensagens.length)).toEqual([1, 1]);
  });

  it('com a planilha fora do ar, responde sem a ficha e avisa', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const s = servicos({
      oraculo: oraculo([]),
      log: { warn: vi.fn(), info: vi.fn() },
      fichas: () => ({
        buscarFicha: () => Promise.reject(new ErroPlanilha('indisponivel', 'fora do ar')),
      }),
    });
    const c = chamar(oraculoCmd, 'perguntar', { pergunta: 'como ataco?' }, s, false);
    await c.executar();
    expect(c.respostas[0]?.embeds?.[0]?.toJSON().footer?.text).toContain('Sem a ficha');
    await expect(
      chamar(
        oraculoCmd,
        'perguntar',
        { pergunta: 'como ataco?', ficha: true },
        s,
        false,
      ).executar(),
    ).rejects.toThrow('fora do ar');
  });
});
