import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Comando } from '../src/bot/comando.ts';
import { fichaCmd } from '../src/bot/comandos/ficha.ts';
import { inventarioCmd } from '../src/bot/comandos/inventario.ts';
import { mestreCmd } from '../src/bot/comandos/mestre.ts';
import { personagemCmd, vinculoCmd } from '../src/bot/comandos/vinculos.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { BaseConhecimento } from '../src/oraculo/conhecimento.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';
import { lerFicha } from '../src/sheets/parser.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';

const G = 'g1';
const catalogo = carregarCatalogo();
let dados: Armazenamento;
let privados: { para: string; texto: string }[];
let noCanal: string[];
beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
  privados = [];
  noCanal = [];
});
afterEach(() => {
  dados.fechar();
});

const fichas = {
  encontrarAba: (n: string) =>
    Promise.resolve(['Ravi', 'Ling'].find((a) => a.toLowerCase() === n.toLowerCase())),
  listarPersonagens: () => Promise.resolve(['Ravi', 'Ling']),
  buscarFicha: (aba: string) => Promise.resolve(lerFicha(aba, [])),
};

function interagir(o: {
  usuario?: string;
  mestre?: boolean;
  sub?: string;
  opcoes?: Record<string, string>;
  customId?: string;
  campos?: Record<string, string>;
}) {
  const respostas: string[] = [];
  const guardar = (r: unknown) => {
    respostas.push(JSON.stringify(r));
    return Promise.resolve();
  };
  const enviar = (r: unknown) => {
    noCanal.push(JSON.stringify(r));
    return Promise.resolve();
  };
  const pegar = (n: string) => o.opcoes?.[n] ?? null;
  const i = {
    guildId: G,
    guild: {
      id: G,
      name: 'Mesa',
      ownerId: 'dono',
      channels: { fetch: () => Promise.resolve({ isTextBased: () => true, send: enviar }) },
      client: {
        users: {
          send: (para: string, m: unknown) => {
            privados.push({ para, texto: JSON.stringify(m) });
            return Promise.resolve();
          },
        },
      },
    },
    user: { id: o.usuario ?? 'u1' },
    member: {
      displayName: 'Dana',
      permissions: { has: () => o.mestre ?? false },
      roles: { cache: new Map() },
    },
    message: {},
    customId: o.customId ?? '',
    fields: { getTextInputValue: (n: string) => o.campos?.[n] ?? '' },
    options: {
      getSubcommand: () => o.sub ?? '',
      getString: pegar,
      getBoolean: () => null,
      getFocused: (cheio?: boolean) =>
        cheio ? { name: 'personagem', value: o.opcoes?.foco ?? '' } : (o.opcoes?.foco ?? ''),
    },
    isButton: () => o.customId !== undefined,
    deferred: false,
    replied: false,
    deferReply() {
      this.deferred = true;
      return Promise.resolve();
    },
    deferUpdate() {
      this.deferred = true;
      return Promise.resolve();
    },
    reply: guardar,
    editReply: guardar,
    followUp: guardar,
    update: guardar,
    respond: guardar,
  };
  const s = {
    dados,
    catalogo,
    fichas: () => fichas,
    log: { warn: () => undefined },
    mesasVtt: { doCanal: () => undefined },
  } as unknown as Servicos;
  return {
    respostas,
    executar: (c: Comando) => c.executar(i as never, s),
    clicar: (c: Comando) => c.botoes?.executar(i as never, s),
    enviar: (c: Comando) => c.formularios?.executar(i as never, s),
    completar: (c: Comando) => c.autocompletar?.(i as never, s),
  };
}

describe('cada jogador vê só a própria ficha', () => {
  it('recusa a ficha de outro no comando e no botão, e aceita para o mestre', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const alheia = { sub: 'ver', opcoes: { personagem: 'Ling' } };
    await expect(interagir(alheia).executar(fichaCmd)).rejects.toThrow('só pode abrir as suas');
    await expect(interagir({ customId: 'ficha|inventario|Ling' }).clicar(fichaCmd)).rejects.toThrow(
      'só pode abrir as suas',
    );
    await interagir({ ...alheia, mestre: true }).executar(fichaCmd);
    await interagir({ customId: 'ficha|inventario|Ravi' }).clicar(fichaCmd);
    await interagir({ sub: 'ver', opcoes: { personagem: 'ravi' } }).executar(fichaCmd);
  });

  it('abre a ficha em particular por padrão', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const c = interagir({ sub: 'ver' });
    await c.executar(fichaCmd);
    expect(c.respostas[0]).toContain('"flags":64');
  });

  it('não sugere os nomes das fichas dos outros', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const ver = interagir({ sub: 'ver' });
    await ver.completar(fichaCmd);
    expect(ver.respostas).toEqual(['[{"name":"Ravi","value":"Ravi"}]']);
    const pedir = interagir({ sub: 'pedir' });
    await pedir.completar(personagemCmd);
    expect(pedir.respostas).toEqual(['[]']);
  });

  it('as sugestões do mestre não mostram nada a um jogador', async () => {
    const c = interagir({ sub: 'recompensa' });
    await c.completar(mestreCmd);
    expect(c.respostas).toEqual(['[]']);
  });

  it('usar um item de outro personagem é recusado, e só o mestre adiciona', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const usar = { sub: 'usar', opcoes: { personagem: 'Ling', item: 'Corda' } };
    await expect(interagir(usar).executar(inventarioCmd)).rejects.toThrow('só pode abrir as suas');
    await expect(
      interagir({ sub: 'adicionar', opcoes: { item: 'Corda' } }).executar(inventarioCmd),
    ).rejects.toThrow('Só o mestre');
  });

  it('o Oráculo recebe a regra só quando fala com um jogador', async () => {
    const base = new BaseConhecimento('persona', []);
    const montar = (acesso: 'publico' | 'mestre') =>
      montarPrompt(base, catalogo, { pergunta: 'qual o nível da Ling?', acesso, historico: [] });
    expect((await montar('publico')).sistema).toContain('ficha de outro personagem');
    expect((await montar('mestre')).sistema).not.toContain('ficha de outro personagem');
  });
});

describe('pedidos de personagem', () => {
  const pedir = () =>
    interagir({ usuario: 'u2', sub: 'pedir', opcoes: { personagem: 'Ravi' } }).executar(
      personagemCmd,
    );

  it('avisam o dono do servidor quando não há canal', async () => {
    await pedir();
    expect(privados.map((p) => p.para)).toEqual(['dono']);
  });

  it('vão para o canal com botões, e o mestre aprova por eles uma vez só', async () => {
    dados.servidores.alterar(G, { canalAvisos: 'c1' });
    await pedir();
    await pedir();
    expect(noCanal).toHaveLength(1);
    expect(noCanal[0]).toContain('vinculo|aprovar|u2|Ravi');
    const botao = { customId: 'vinculo|aprovar|u2|Ravi' };
    await expect(interagir(botao).clicar(vinculoCmd)).rejects.toThrow('Só o mestre');
    await interagir({ ...botao, mestre: true }).clicar(vinculoCmd);
    expect(dados.vinculos.ehDono(G, 'u2', 'Ravi')).toBe(true);
    expect(privados.map((p) => p.para)).toEqual(['u2']);
    await expect(
      interagir({ customId: 'vinculo|recusar|u2|Ravi', mestre: true }).clicar(vinculoCmd),
    ).rejects.toThrow('já foi respondido');
    expect(dados.vinculos.ehDono(G, 'u2', 'Ravi')).toBe(true);
  });
});

describe('/mestre teste', () => {
  const publicar = async (jogador = '') => {
    const c = interagir({
      mestre: true,
      customId: `mestre|teste|PRE|normal|${jogador}`,
      campos: { dificuldade: '37', motivo: 'atravessar a ponte' },
    });
    await c.enviar(mestreCmd);
    return c.respostas[0] ?? '';
  };

  it('publica o botão sem mostrar a dificuldade e deixa rolar uma vez', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    const texto = await publicar();
    expect(texto).toContain('mestre|rolar|1');
    expect(texto).not.toContain('37');
    const c = interagir({ customId: 'mestre|rolar|1' });
    await c.clicar(mestreCmd);
    expect(c.respostas[0]).toContain('em Precisão');
    expect(c.respostas[0]).not.toContain('37');
    await expect(interagir({ customId: 'mestre|rolar|1' }).clicar(mestreCmd)).rejects.toThrow(
      'Você já rolou',
    );
  });

  it('pedido para uma pessoa só aceita ela', async () => {
    dados.vinculos.aprovar(G, 'u1', 'Ravi', 'm');
    await publicar('u9');
    await expect(interagir({ customId: 'mestre|rolar|1' }).clicar(mestreCmd)).rejects.toThrow(
      'para outra pessoa',
    );
  });

  it('recusa dificuldade fora do limite', async () => {
    const c = interagir({
      mestre: true,
      customId: 'mestre|teste|PRE|normal|',
      campos: { dificuldade: '99' },
    });
    await expect(c.enviar(mestreCmd)).rejects.toThrow('número de 1 a 60');
  });
});
