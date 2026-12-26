import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cifrarAviso,
  decifrarAviso,
  escreverCodigo,
  lerCodigo,
  lerPareamento,
  novaChave,
  textoDoAviso,
} from '@coalizao/compartilhado/ligacao.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import type { Comando } from '../src/bot/comando.ts';
import { mesaCmd } from '../src/bot/comandos/mesaVtt.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { enderecoPublico } from '../src/vtt/ligacao.ts';
import { LigacoesVtt } from '../src/vtt/ligacoes.ts';

const G = 'g1';
const mesa: MesaVtt = {
  mesa: 'mesa-de-teste',
  nome: 'Quinta',
  webhookId: '123456',
  webhookToken: 'a'.repeat(60),
  mensagemId: '654321',
  chave: novaChave(),
  guildId: G,
  canalId: 'c1',
  criadoPor: 'm',
};
const log = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

let dados: Armazenamento;
let ligacoes: LigacoesVtt;
let aviso: string;
let statusDoAviso: number;
let publicadas: string[];

const discordFalso = ((_url: string, opcoes: RequestInit) => {
  if (opcoes.method === 'POST') {
    const corpo = JSON.parse(opcoes.body as string) as {
      content: string;
      allowed_mentions: object;
    };
    expect(corpo.allowed_mentions).toEqual({ parse: [] });
    publicadas.push(corpo.content);
    return Promise.resolve(new Response(null, { status: 204 }));
  }
  return Promise.resolve(Response.json({ content: aviso }, { status: statusDoAviso }));
}) as typeof fetch;

beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
  dados.mesas.guardar(mesa);
  aviso = textoDoAviso('Quinta', cifrarAviso(mesa, null));
  statusDoAviso = 200;
  publicadas = [];
  ligacoes = new LigacoesVtt({
    mesas: dados.mesas,
    log,
    buscar: discordFalso,
    conferirMs: 30,
    juntarMs: 20,
    enderecoValido: () => true,
  });
});
afterEach(() => {
  ligacoes.parar();
  dados.fechar();
});

function interagir(o: { sub?: string; opcoes?: Record<string, string>; botao?: string }) {
  const respostas: string[] = [];
  const guardar = (r: unknown) => {
    respostas.push(JSON.stringify(r));
    return Promise.resolve();
  };
  const webhook = {
    id: '777777',
    token: 'b'.repeat(60),
    send: () => Promise.resolve({ id: '888888' }),
    delete: () => Promise.resolve(),
  };
  const apagados: string[] = [];
  const i = {
    guildId: G,
    guild: { members: { me: {} } },
    client: {
      deleteWebhook: (id: string) => {
        apagados.push(id);
        return Promise.resolve();
      },
    },
    channel: {
      id: 'c1',
      type: 0,
      permissionsFor: () => ({ has: () => true }),
      createWebhook: () => Promise.resolve(webhook),
    },
    user: { id: 'u1' },
    member: { permissions: { has: () => true }, roles: { cache: new Map() } },
    customId: o.botao ?? '',
    options: {
      getSubcommand: () => o.sub ?? '',
      getString: (n: string) => o.opcoes?.[n] ?? null,
      getChannel: () => null,
    },
    deferred: false,
    replied: false,
    deferReply() {
      this.deferred = true;
      return Promise.resolve();
    },
    reply: guardar,
    editReply: guardar,
  };
  const s = { dados, log, mesasVtt: ligacoes } as unknown as Servicos;
  return {
    respostas,
    apagados,
    executar: (c: Comando) => c.executar(i as never, s),
    clicar: (c: Comando) => c.botoes?.executar(i as never, s),
  };
}

describe('código e aviso da ligação', () => {
  it('o código vai e volta, e um código estragado é recusado', () => {
    const pareamento = lerPareamento(mesa);
    if (!pareamento) throw new Error('pareamento inválido');
    expect(lerCodigo(` ${escreverCodigo(pareamento)}\n`)).toEqual(pareamento);
    expect(pareamento).not.toHaveProperty('guildId');
    expect(lerCodigo('mesa1.lixo')).toBeNull();
    expect(lerCodigo(escreverCodigo({ ...pareamento, webhookToken: '../../x' }))).toBeNull();
  });

  it('só a chave e a mesa certas leem o aviso', () => {
    const texto = textoDoAviso('Quinta', cifrarAviso(mesa, 'https://a.trycloudflare.com'));
    expect(texto).not.toContain('trycloudflare');
    expect(decifrarAviso(mesa, texto)).toEqual({ endereco: 'https://a.trycloudflare.com' });
    expect(decifrarAviso({ ...mesa, chave: novaChave() }, texto)).toBeNull();
    expect(decifrarAviso({ ...mesa, mesa: 'outra-mesa' }, texto)).toBeNull();
  });

  it('o bot só visita endereços públicos', () => {
    expect(enderecoPublico('https://a-b.trycloudflare.com')).toBe(true);
    for (const ruim of [
      'http://a.trycloudflare.com',
      'https://169.254.169.254',
      'https://[::1]',
      'https://localhost',
      'https://vm.internal',
      'https://a.com:8443',
      'https://u@a.com',
      'lixo',
    ]) {
      expect(enderecoPublico(ruim), ruim).toBe(false);
    }
  });
});

describe('/mesa', () => {
  it('conecta, troca a chave ao repetir o nome e desconecta', async () => {
    const primeira = interagir({ sub: 'conectar', opcoes: { nome: 'Sexta' } });
    await primeira.executar(mesaCmd);
    const antes = dados.mesas.buscar(G, 'sexta');
    expect(antes).toMatchObject({ nome: 'Sexta', webhookId: '777777', mensagemId: '888888' });
    const codigo = /mesa1\.[\w-]+/.exec(primeira.respostas[0] ?? '')?.[0] ?? '';
    expect(lerCodigo(codigo)?.chave).toBe(antes?.chave);

    const segunda = interagir({ sub: 'conectar', opcoes: { nome: 'SEXTA' } });
    await segunda.executar(mesaCmd);
    const depois = dados.mesas.buscar(G, 'sexta');
    expect(depois?.mesa).toBe(antes?.mesa);
    expect(depois?.chave).not.toBe(antes?.chave);
    expect(segunda.apagados).toEqual(['777777']);

    await interagir({ sub: 'desconectar', opcoes: { mesa: 'Sexta' } }).executar(mesaCmd);
    expect(dados.mesas.buscar(G, 'sexta')).toBeUndefined();
  });

  it('explica quando não há mesa aberta ou o aviso foi apagado', async () => {
    await expect(interagir({ sub: 'entrar' }).executar(mesaCmd)).rejects.toThrow('Nenhuma mesa');
    statusDoAviso = 404;
    ligacoes.iniciar();
    await vi.waitFor(() => {
      expect(ligacoes.de(mesa.mesa)?.avisoPerdido).toBe(true);
    });
    const ver = interagir({ sub: 'ver' });
    await ver.executar(mesaCmd);
    expect(ver.respostas[0]).toContain('foi apagado');
  });
});

describe('bot e VTT de verdade', () => {
  let servidor: ChildProcess;
  let pasta: string;
  let endereco: string;
  const abertos: WebSocket[] = [];

  beforeEach(async () => {
    const porta = await new Promise<number>((resolver) => {
      const sonda = createServer().listen(0, () => {
        const { port } = sonda.address() as AddressInfo;
        sonda.close(() => {
          resolver(port);
        });
      });
    });
    pasta = mkdtempSync(join(tmpdir(), 'bot-vtt-'));
    writeFileSync(
      join(pasta, 'discord.json'),
      JSON.stringify({ link: mesa, opensInternet: false }),
    );
    endereco = `http://127.0.0.1:${porta}`;
    servidor = spawn(process.execPath, ['vtt/src/server/index.ts'], {
      env: { ...process.env, PORT: String(porta), VTT_DATA_DIR: pasta, MASTER_PASSWORD: '' },
      stdio: 'ignore',
    });
    await vi.waitFor(async () => {
      expect((await fetch(`${endereco}/api/status`)).ok).toBe(true);
    }, 15_000);
  }, 20_000);

  afterEach(async () => {
    for (const ws of abertos.splice(0)) ws.terminate();
    if (servidor.signalCode === null && servidor.exitCode === null) {
      const saiu = new Promise((r) => servidor.once('exit', r));
      servidor.kill('SIGKILL');
      await saiu;
    }
    rmSync(pasta, { recursive: true, force: true });
  });

  async function falar(...mensagens: object[]) {
    const ws = new WebSocket(endereco.replace('http', 'ws'));
    abertos.push(ws);
    const caixa: Record<string, unknown>[] = [];
    ws.on('message', (d: Buffer) => {
      caixa.push(JSON.parse(d.toString()) as Record<string, unknown>);
    });
    await new Promise((r) => ws.once('open', r));
    for (const m of mensagens) ws.send(JSON.stringify(m));
    const receber = (tipo: string) =>
      vi.waitFor(() => {
        const m = caixa.find((x) => x.type === tipo);
        if (!m) throw new Error(`sem ${tipo}`);
        return m;
      }, 3_000);
    return { ws, receber };
  }

  it('acha a mesa pelo aviso, entrega o link pessoal e publica as rolagens', async () => {
    const heroi = { id: 'ana', tableId: 1, name: 'Ana', entityType: 'hero', password: '1234' };
    const mestre = await falar(
      { type: 'host_hello' },
      { type: 'roster_update', characters: [heroi] },
      { type: 'game_state_update', data: { order: [], entityMap: { 1: heroi } } },
    );
    await mestre.receber('host_welcome');
    ligacoes.iniciar();
    aviso = textoDoAviso('Quinta', cifrarAviso(mesa, endereco));
    await vi.waitFor(() => {
      expect(ligacoes.de(mesa.mesa)?.estado?.mestre).toBe(true);
    }, 5_000);

    const semPersonagem = interagir({ sub: 'entrar' });
    await semPersonagem.executar(mesaCmd);
    expect(semPersonagem.respostas[0]).not.toContain('entrada=');

    dados.vinculos.aprovar(G, 'u1', 'Ana', 'm');
    const pedido = interagir({ botao: `mesa|entrar|${mesa.mesa}` });
    await pedido.clicar(mesaCmd);
    const link = /player\.html\?code=(\w{6})#entrada=([\w-]+)/.exec(pedido.respostas[0] ?? '');
    expect(link).not.toBeNull();

    const jogador = await falar({
      type: 'join',
      campaignCode: link?.[1],
      playerName: 'Discord',
      ticket: link?.[2],
    });
    expect(await jogador.receber('welcome')).toMatchObject({ playerName: 'Ana' });
    const rolar = (extra: object) =>
      JSON.stringify({ type: 'player_action', data: { kind: 'roll', sides: 20, ...extra } });
    jogador.ws.send(rolar({ label: 'Segredo', secret: true }));
    jogador.ws.send(rolar({ label: 'Salto' }));
    jogador.ws.send(rolar({ label: 'Escalada' }));
    await vi.waitFor(() => {
      expect(publicadas.join('\n')).toContain('Escalada');
    }, 3_000);
    expect(publicadas.join('\n')).toContain('Salto');
    expect(publicadas.join('\n')).not.toContain('Segredo');
    expect(dados.mesas.ultimasRolagens(mesa.mesa, 10)).toHaveLength(2);

    servidor.kill('SIGKILL');
    await vi.waitFor(() => {
      expect(ligacoes.de(mesa.mesa)?.estado).toBeNull();
    }, 5_000);
  }, 30_000);
});
