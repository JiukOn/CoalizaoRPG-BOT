import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mesaCmd } from '../src/bot/comandos/mesaVtt.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { abrirArmazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { CopiaDaMesa, CopiasDaCampanha } from '../src/vtt/copias.ts';
import { calado } from './servicosFalsos.ts';

const DIA = 24 * 60 * 60_000;
const INICIO = Date.parse('2026-12-01T12:00:00Z');
const CAMPANHA = 'abcdef01-2345-6789-abcd-ef0123456789';
const mesa: MesaVtt = {
  mesa: 'mesa-de-teste',
  nome: 'Mesa de Quinta!',
  webhookId: '123456',
  webhookToken: 'a'.repeat(60),
  mensagemId: '654321',
  chave: 'A'.repeat(43),
  guildId: 'g1',
  canalId: 'c1',
  criadoPor: 'mestre',
};

let raiz: string;
let copias: CopiasDaCampanha;
let vtt: Server;
let endereco: string;
let pedidos: { metodo: string; senha: string; corpo: string }[];
let status: number;
let abertas: CopiaDaMesa[];

beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'copias-'));
  copias = new CopiasDaCampanha(raiz);
  pedidos = [];
  abertas = [];
  status = 200;
  vtt = createServer((req, res) => {
    void buffer(req).then((corpo) => {
      pedidos.push({
        metodo: `${req.method} ${req.url}`,
        senha: req.headers.authorization ?? '',
        corpo: corpo.toString(),
      });
      res.statusCode = status;
      res.end(req.method === 'PUT' ? '{"file":"da-nuvem_1.coalizao"}' : 'campanha');
    });
  });
  await new Promise<void>((pronto) => vtt.listen(0, '127.0.0.1', pronto));
  endereco = `http://127.0.0.1:${(vtt.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const c of abertas) c.parar();
  vtt.closeAllConnections();
  await new Promise((pronto) => vtt.close(pronto));
  rmSync(raiz, { recursive: true, force: true });
});

const guardar = (em: number, campanha = 'abcdef01', conteudo = 'x') =>
  copias.guardar(
    mesa,
    { campanha, revisao: em },
    Readable.from([Buffer.from(conteudo)]),
    em,
    new AbortController().signal,
  );

function copiaDaMesa(versao: () => string | null) {
  const contadas: number[] = [];
  const copia = new CopiaDaMesa({
    mesa,
    copias,
    log: calado,
    pedirSenha: () =>
      Promise.resolve({ type: 'bot_copia_senha', pedido: 'p', senha: 'segredo', versao: versao() }),
    contar: (em) => contadas.push(em),
    comecarMs: 5,
  });
  abertas.push(copia);
  return { copia, contadas };
}

const aberta = (mestre = true) => ({ endereco, codigo: 'ABC', mestre, jogadores: [] });

describe('cópias da campanha do VTT', () => {
  it('guarda só para o dono do arquivo, sem sobras', async () => {
    await guardar(INICIO, 'abcdef01', 'conteúdo');
    const [copia] = copias.listar('g1');
    expect(copia).toMatchObject({ em: INICIO, mesa: 'mesa-de-quinta', campanha: 'abcdef01' });
    expect(readFileSync(copia?.arquivo ?? '', 'utf8')).toBe('conteúdo');
    expect(statSync(copia?.arquivo ?? '').mode & 0o777).toBe(
      process.platform === 'win32' ? 0o666 : 0o600,
    );
    expect(readdirSync(join(raiz, 'g1'))).toHaveLength(1);
    expect(copias.listar('g2')).toEqual([]);
  });

  it('fica com a última de cada dia, 5 por campanha e 10 por servidor', async () => {
    await guardar(INICIO);
    await guardar(INICIO + 1000);
    expect(copias.listar('g1').map((c) => c.em)).toEqual([INICIO + 1000]);
    for (let d = 1; d < 8; d++) await guardar(INICIO + d * DIA);
    expect(copias.listar('g1')).toHaveLength(5);
    for (const outra of ['11111111', '22222222']) {
      for (let d = 10; d < 15; d++) await guardar(INICIO + d * DIA + Number(outra[0]), outra);
    }
    expect(copias.listar('g1')).toHaveLength(10);
  });

  it('não deixa arquivo pela metade quando a mesa cai', async () => {
    const quebrada = Readable.from(
      (function* () {
        yield Buffer.from('meio');
        throw new Error('caiu');
      })(),
    );
    const guardando = copias.guardar(
      mesa,
      { campanha: 'abcdef01', revisao: 1 },
      quebrada,
      INICIO,
      new AbortController().signal,
    );
    await expect(guardando).rejects.toThrow('caiu');
    expect(readdirSync(join(raiz, 'g1'))).toEqual([]);
  });

  it('copia ao abrir, e de novo só se a campanha mudou', async () => {
    let revisao = 1;
    const { copia, contadas } = copiaDaMesa(() => `${CAMPANHA}:${revisao}`);
    copia.mudar(aberta());
    await vi.waitFor(() => {
      expect(contadas).toHaveLength(1);
    });
    expect(pedidos).toEqual([
      { metodo: 'GET /api/campaign-copy', senha: 'Bearer segredo', corpo: '' },
    ]);

    copia.mudar(aberta(false));
    await vi.waitFor(() => {
      expect(contadas).toHaveLength(2);
    });
    expect(pedidos).toHaveLength(1);

    revisao = 2;
    copia.mudar(aberta());
    copia.mudar(aberta(false));
    await vi.waitFor(() => {
      expect(copias.listar('g1')).toMatchObject([{ revisao: 2 }]);
    });
  });

  it('copia de novo quando o mestre sai no meio de uma cópia', async () => {
    let revisao = 1;
    let soltar = () => {};
    const { copia, contadas } = copiaDaMesa(() => `${CAMPANHA}:${revisao}`);
    const guardarDeVerdade = copias.guardar.bind(copias);
    const guardada = vi.spyOn(copias, 'guardar').mockImplementationOnce(async (...p) => {
      await new Promise<void>((pronto) => {
        soltar = pronto;
      });
      await guardarDeVerdade(...p);
    });
    copia.mudar(aberta());
    await vi.waitFor(() => {
      expect(guardada).toHaveBeenCalledTimes(1);
    });
    revisao = 2;
    copia.mudar(aberta(false));
    await new Promise((pronto) => setTimeout(pronto, 40));
    soltar();
    await vi.waitFor(() => {
      expect(contadas.length).toBeGreaterThanOrEqual(2);
      expect(copias.listar('g1')[0]).toMatchObject({ revisao: 2 });
    });
  });

  it('não guarda nada sem campanha ou com a mesa recusando', async () => {
    const vazia = copiaDaMesa(() => null);
    vazia.copia.mudar(aberta());
    status = 403;
    const recusada = copiaDaMesa(() => `${CAMPANHA}:1`);
    recusada.copia.mudar(aberta());
    await vi.waitFor(() => {
      expect(pedidos).toHaveLength(1);
    });
    expect(copias.listar('g1')).toEqual([]);
  });

  it('só o mestre vê as cópias e manda uma de volta', async () => {
    await guardar(INICIO, 'abcdef01', 'campanha guardada');
    const dados = abrirArmazenamento(':memory:');
    dados.mesas.guardar(mesa);
    const { copia } = copiaDaMesa(() => `${CAMPANHA}:1`);
    copia.mudar(aberta());
    const s = {
      env: {},
      log: calado,
      dados,
      copias,
      mesasVtt: { de: () => ({ estado: aberta() }), copiaDe: () => copia },
    } as unknown as Servicos;
    const interacao = (mestre: boolean) => {
      const respostas: string[] = [];
      const guardarResposta = (r: unknown) => {
        respostas.push(JSON.stringify(r));
        return Promise.resolve();
      };
      return {
        respostas,
        i: {
          guildId: 'g1',
          user: { id: 'u1' },
          customId: `mesa|copia|${INICIO}`,
          options: { getSubcommand: () => 'copias' },
          member: {
            id: 'u1',
            permissions: { has: () => mestre },
            roles: { cache: new Map() },
          },
          guild: { ownerId: 'dono' },
          deferReply: () => Promise.resolve(),
          deferred: true,
          reply: guardarResposta,
          editReply: guardarResposta,
        } as never,
      };
    };
    const jogador = interacao(false);
    await expect(mesaCmd.executar(jogador.i, s)).rejects.toThrow();
    await expect(mesaCmd.botoes?.executar(jogador.i, s)).rejects.toThrow();
    expect(pedidos.filter((p) => p.metodo.startsWith('PUT'))).toEqual([]);

    const mestre = interacao(true);
    await mesaCmd.executar(mestre.i, s);
    expect(mestre.respostas[0]).toContain(`mesa|copia|${INICIO}`);
    await mesaCmd.botoes?.executar(mestre.i, s);
    expect(mestre.respostas[1]).toContain('da-nuvem_1.coalizao');
    expect(pedidos.find((p) => p.metodo.startsWith('PUT'))?.corpo).toBe('campanha guardada');
    dados.fechar();
  });
});
