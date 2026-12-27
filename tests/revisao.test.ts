import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JWT } from 'google-auth-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comando } from '../src/bot/comando.ts';
import { rolarCmd } from '../src/bot/comandos/dados.ts';
import { fichaCmd } from '../src/bot/comandos/ficha.ts';
import { guildaCmd, personagemCmd, vinculoCmd } from '../src/bot/comandos/vinculos.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { validarCriacao } from '../src/core/criacao.ts';
import { BaseConhecimento } from '../src/oraculo/conhecimento.ts';
import { planejar } from '../src/oraculo/orquestrador.ts';
import { erroPorStatus } from '../src/oraculo/provedores/tipos.ts';
import { ClientePlanilha } from '../src/sheets/cliente.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';

const G = 'g1';
const catalogo = carregarCatalogo();

interface Resposta {
  embeds: {
    toJSON(): { description?: string; fields?: { value: string }[] };
  }[];
}

let dados: Armazenamento;
beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
});
afterEach(() => {
  dados.fechar();
  vi.restoreAllMocks();
});

function chamar(
  cmd: Comando,
  sub: string,
  opcoes: Record<string, string | boolean>,
  o: { mestre?: boolean; fichas?: Record<string, unknown> } = {},
) {
  const respostas: Resposta[] = [];
  const ordem: string[] = [];
  const guardar = (r: Resposta) => {
    ordem.push('resposta');
    respostas.push(r);
    return Promise.resolve();
  };
  const i = {
    guildId: G,
    guild: { id: G, name: 'Mesa', client: { users: { send: () => Promise.resolve() } } },
    user: { id: 'u1' },
    member: {
      displayName: 'Dana',
      permissions: { has: () => o.mestre ?? true },
      roles: { cache: new Map() },
    },
    options: {
      getSubcommand: () => sub,
      getString: (n: string) => opcoes[n] ?? null,
      getBoolean: (n: string) => opcoes[n] ?? null,
      getUser: () => ({ id: 'j1', bot: false }),
      getFocused: () => '',
    },
    deferred: false,
    replied: false,
    deferReply() {
      this.deferred = true;
      ordem.push('adiou');
      return Promise.resolve();
    },
    reply: guardar,
    editReply: guardar,
    respond: guardar,
  };
  const fichas = {
    encontrarAba: () => {
      ordem.push('planilha');
      return Promise.resolve(undefined);
    },
    listarPersonagens: () => Promise.resolve([]),
    ...o.fichas,
  };
  const s = {
    dados,
    catalogo,
    fichas: () => fichas,
    mesasVtt: { doCanal: () => undefined },
  } as unknown as Servicos;
  return {
    respostas,
    ordem,
    executar: () => cmd.executar(i as never, s),
    completar: () => cmd.autocompletar?.(i as never, s),
  };
}

describe('/rolar', () => {
  it('mostra o dado que saiu quando há modificador', async () => {
    const c = chamar(rolarCmd, '', { dados: '1d20+2' });
    await c.executar();
    const m = /^\[(\d+)\] \+2 = \*\*(\d+)\*\*$/.exec(
      c.respostas[0]?.embeds[0]?.toJSON().description ?? '',
    );
    expect(m).not.toBeNull();
    expect(Number(m?.[2])).toBe(Number(m?.[1]) + 2);
  });

  it('um dado sozinho mostra só o total', async () => {
    const c = chamar(rolarCmd, '', { dados: 'd20' });
    await c.executar();
    expect(c.respostas[0]?.embeds[0]?.toJSON().description).toMatch(/^\*\*\d+\*\*$/);
  });
});

describe('vínculos de fichas apagadas da planilha', () => {
  it('o mestre recusa o pedido mesmo sem a aba', async () => {
    dados.vinculos.solicitar(G, 'j1', 'Mório');
    await chamar(vinculoCmd, 'remover', { personagem: 'morio' }).executar();
    expect(dados.vinculos.pendentes(G)).toEqual([]);
  });

  it('aprovar continua exigindo a aba', async () => {
    dados.vinculos.solicitar(G, 'j1', 'Mório');
    await expect(chamar(vinculoCmd, 'aprovar', { personagem: 'morio' }).executar()).rejects.toThrow(
      'Não encontrei essa ficha',
    );
  });

  it('as sugestões incluem fichas ligadas e pedidos', async () => {
    dados.vinculos.solicitar(G, 'u1', 'Mório');
    const remover = chamar(vinculoCmd, 'remover', {});
    await remover.completar();
    const sair = chamar(personagemCmd, 'sair', {});
    await sair.completar();
    const esperado = [[{ name: 'Mório', value: 'Mório' }]];
    expect(remover.respostas).toEqual(esperado);
    expect(sair.respostas).toEqual(esperado);
  });

  it('quem não é mestre não vê os pedidos nas sugestões', async () => {
    dados.vinculos.solicitar(G, 'j1', 'Mório');
    const c = chamar(vinculoCmd, 'remover', {}, { mestre: false });
    await c.completar();
    expect(c.respostas).toEqual([[]]);
  });
});

describe('/ficha', () => {
  it('historico adia a resposta antes de consultar a planilha', async () => {
    const c = chamar(fichaCmd, 'historico', { personagem: 'Ravi' });
    await expect(c.executar()).rejects.toThrow();
    expect(c.ordem).toEqual(['adiou', 'planilha']);
  });

  it('ver respeita o cargo de jogador', async () => {
    dados.servidores.alterar(G, { cargoJogador: 'c' });
    await expect(
      chamar(fichaCmd, 'ver', { personagem: 'Ravi' }, { mestre: false }).executar(),
    ).rejects.toThrow('cargo de jogador');
  });

  it('criar recusa aba que o bot confundiria com guilda', () => {
    const r = validarCriacao(
      {
        nome: 'Guilda Silva',
        idade: 20,
        especie: '',
        classe: '',
        personalidade: '',
        aura: '',
        historia: '',
        atributos: { VIT: 0, DEX: 0, CRM: 0, FRC: 0, INT: 0, RES: 0, PRE: 0, ENR: 0 },
      },
      catalogo,
    );
    expect(r.ok ? [] : r.erros.filter((e) => e.includes('reservado'))).toHaveLength(1);
  });
});

describe('/guilda', () => {
  it('um inventário enorme cabe numa mensagem do Discord', async () => {
    const itens = Array.from({ length: 400 }, (_, k) => ({
      nome: `Item bem comprido número ${k}`,
      quantidade: 1,
    }));
    const membros = itens.map((x) => ({ nome: x.nome, cargo: 'Aprendiz' }));
    const c = chamar(
      guildaCmd,
      '',
      {},
      {
        fichas: {
          buscarGuilda: () => Promise.resolve({ nome: 'Polaris', membros, inventario: itens }),
        },
      },
    );
    await c.executar();
    expect(JSON.stringify(c.respostas[0]?.embeds[0]?.toJSON()).length).toBeLessThan(6_000);
  });
});

describe('planilha', () => {
  it('pede datas como texto, para "5/10" não virar número de série', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'coalizao-'));
    const arquivo = join(pasta, 'g.json');
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    writeFileSync(
      arquivo,
      JSON.stringify({
        client_email: 'bot@exemplo.com',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      }),
    );
    const pedir = vi
      .spyOn(JWT.prototype, 'request')
      .mockResolvedValue({ data: { valueRanges: [] } } as never);
    await new ClientePlanilha({ planilhaId: 'p', arquivoCredenciais: arquivo }).lerIntervalos([
      'A1',
    ]);
    rmSync(pasta, { recursive: true });
    expect(pedir.mock.calls[0]?.[0].url).toContain('dateTimeRenderOption=FORMATTED_STRING');
  });
});

describe('Oráculo', () => {
  const evento = (id: string, quem: string, acesso: 'publico' | 'mestre') => ({
    nome: `${id}.md`,
    acesso,
    conteudo: `---\nid: ${id}\ntitulo: Evento ${id}\npersonagens: ${quem} (luta)\n---\nTexto.`,
  });
  const base = new BaseConhecimento('p', [
    evento('H010', 'Ravi', 'publico'),
    evento('H020', 'Zorvath', 'mestre'),
  ]);

  it('não confirma ao jogador um personagem que só existe no material do mestre', () => {
    const plano = (acesso: 'publico' | 'mestre') =>
      planejar(base, { pergunta: 'Quem é o Zorvath?', acesso, historico: [] });
    expect(plano('publico').personagens).toEqual([]);
    expect(plano('publico').desconhecidos).toEqual(['Zorvath']);
    expect(plano('mestre').personagens).toEqual(['Zorvath']);
  });

  it('falta de crédito é tratada como cota, e não como pedido inválido', () => {
    const semCredito = 'Your credit balance is too low to access the Anthropic API.';
    expect(erroPorStatus(400, semCredito).tipo).toBe('cota');
    expect(erroPorStatus(402).tipo).toBe('cota');
    expect(erroPorStatus(400, 'Invalid value').tipo).toBe('invalido');
  });
});

describe('esquecer servidor', () => {
  it('apaga também códigos, tentativas e personagens assumidos', () => {
    dados.acessos.gerar(G, 'Ravi', 'm');
    dados.acessos.falhou(G, 'u1', 'Ravi');
    dados.assumidos.assumir(G, 'm', 'Ravi', 60_000);
    dados.servidores.esquecer(G);
    expect(dados.acessos.tem(G, 'Ravi')).toBe(false);
    expect(dados.assumidos.atual(G, 'm')).toBeUndefined();
    expect(dados.db.prepare('SELECT COUNT(*) AS n FROM tentativas_acesso').get()).toEqual({ n: 0 });
  });
});
