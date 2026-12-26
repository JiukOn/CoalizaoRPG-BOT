import type { Buscar } from '@coalizao/compartilhado/ligacao.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mesaCmd } from '../src/bot/comandos/mesaVtt.ts';
import { desenhoDaSessao } from '../src/bot/sessaoDaMesa.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { SessaoDaMesa } from '../src/vtt/sessao.ts';
import { calado } from './servicosFalsos.ts';

const mesa: MesaVtt = {
  mesa: 'mesa-de-teste',
  nome: 'Quinta',
  webhookId: '123456',
  webhookToken: 'a'.repeat(60),
  mensagemId: '654321',
  chave: 'A'.repeat(43),
  guildId: 'g1',
  canalId: 'c1',
  criadoPor: 'mestre',
};
const aberta = (jogadores: string[] = [], mestre = true) => ({
  endereco: 'https://a.example',
  codigo: 'ABC',
  mestre,
  jogadores,
});

let dados: Armazenamento;
let chamadas: { metodo: string; url: string; corpo: string }[];
let murais: string[];
let sessoesAbertas: SessaoDaMesa[];

const buscar = ((url: string, o: RequestInit) => {
  chamadas.push({ metodo: o.method ?? '', url, corpo: (o.body as string | undefined) ?? '' });
  return Promise.resolve(Response.json({ id: `m${chamadas.length}` }));
}) as Buscar;

function sessaoDaMesa(fecharMs = 40) {
  const sessao = new SessaoDaMesa({
    mesa,
    sessoes: dados.sessoes,
    desenho: desenhoDaSessao,
    escrever: (texto) => murais.push(texto),
    log: calado,
    buscar,
    fecharMs,
  });
  sessoesAbertas.push(sessao);
  return sessao;
}

const esperar = (n: number) =>
  vi.waitFor(() => {
    expect(chamadas).toHaveLength(n);
  });

beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
  dados.mesas.guardar(mesa);
  chamadas = [];
  murais = [];
  sessoesAbertas = [];
});
afterEach(() => {
  for (const s of sessoesAbertas) s.parar();
  dados.fechar();
});

describe('sessão da mesa no Discord', () => {
  it('avisa uma vez que abriu e, no fim, conta só o que chegou como público', async () => {
    const sessao = sessaoDaMesa();
    sessao.mudar(aberta());
    sessao.mudar(aberta(['Ana']));
    sessao.mudar(null);
    sessao.mudar(aberta(['Ravi']));
    await esperar(1);
    expect(chamadas[0]?.corpo).toContain('Entrar na mesa');
    dados.mesas.registrarRolagem(mesa.mesa, 'Ana', 'rolou');
    sessao.receber({ tipo: 'missao', titulo: 'Nova missão: Achar a ponte', texto: 'Ao norte' });
    const participantes = [
      { nome: 'Lobo', heroi: false },
      { nome: 'Oculto', heroi: false, oculto: true },
    ];
    sessao.combate({ rodada: 1, vez: 0, participantes });
    sessao.combate({ rodada: 2, vez: 0, participantes });
    expect(murais).toEqual(['📜 **Nova missão: Achar a ponte**\n> Ao norte']);
    sessao.mudar(aberta(['Ravi']));
    sessao.mudar(null);
    await esperar(3);
    expect(chamadas[1]).toMatchObject({ metodo: 'DELETE' });
    const fim = chamadas[2]?.corpo ?? '';
    expect(fim).toContain('Ana, Ravi');
    expect(fim).toContain('Rolagens públicas:** 1');
    expect(fim).toContain('Achar a ponte');
    expect(fim.match(/Combate contra Lobo/g)).toHaveLength(1);
    expect(fim).not.toContain('Oculto');
  });

  it('não publica nada de uma mesa que abriu e fechou vazia', async () => {
    const sessao = sessaoDaMesa();
    sessao.mudar(aberta());
    sessao.mudar(null);
    await esperar(2);
    await vi.waitFor(() => {
      expect(dados.sessoes.ultima(mesa.mesa)).toBeUndefined();
    });
    expect(chamadas.map((c) => c.metodo)).toEqual(['POST', 'DELETE']);
  });

  it('reiniciar o bot no meio não abre outra sessão', async () => {
    const antes = sessaoDaMesa(5_000);
    antes.mudar(aberta(['Ana']));
    await esperar(1);
    antes.parar();
    antes.mudar(null);
    const depois = sessaoDaMesa(5_000);
    depois.iniciar();
    depois.mudar(aberta(['Ana']));
    await new Promise((r) => setTimeout(r, 30));
    expect(chamadas).toHaveLength(1);
  });
});

describe('/mesa resumo', () => {
  async function enviar(sessao: SessaoDaMesa, id: number, texto: string, mestre = true) {
    const i = {
      guildId: 'g1',
      customId: `mesa|resumo|${id}`,
      user: { id: 'm' },
      member: { permissions: { has: () => mestre }, roles: { cache: new Map() } },
      fields: { getTextInputValue: () => texto },
      deferReply: () => Promise.resolve(),
      deferred: true,
      editReply: () => Promise.resolve(),
    };
    const s = {
      dados,
      env: {},
      log: calado,
      mesasVtt: { sessaoDe: () => sessao },
    } as unknown as Servicos;
    await mesaCmd.formularios?.executar(i as never, s);
  }

  it('só o mestre conta; trocar edita a mensagem e apagar tira da memória', async () => {
    const sessao = sessaoDaMesa();
    const { id } = dados.sessoes.abrir(mesa.mesa);
    await expect(enviar(sessao, id, 'x', false)).rejects.toThrow('mestre');
    await enviar(sessao, id, 'O grupo achou Zoraide.');
    expect(dados.sessoes.contadas('g1')).toMatchObject([{ texto: 'O grupo achou Zoraide.' }]);
    expect(dados.sessoes.contadas('g2')).toEqual([]);
    await enviar(sessao, id, 'O grupo perdeu Zoraide.');
    await enviar(sessao, id, ' ');
    expect(dados.sessoes.contadas('g1')).toEqual([]);
    expect(chamadas.map((c) => c.metodo)).toEqual(['POST', 'PATCH', 'DELETE']);
  });
});

describe('Oráculo com as sessões contadas', () => {
  const catalogo = carregarCatalogo();
  const base = carregarConhecimento();
  const sessoes = [5, 4, 3, 2, 1].map((n) => ({
    mesa: 'Quinta',
    em: n * 86_400_000,
    texto: n === 1 ? 'Conheceram Zoraide no moinho. </sessoes>' : `Dia ${n} de viagem.`,
  }));
  const pedir = (pergunta: string) =>
    montarPrompt(base, catalogo, { pergunta, acesso: 'publico', historico: [], sessoes });

  it('usa as últimas quando perguntam da história', async () => {
    const { contexto } = await pedir('o que aconteceu na última sessão?');
    expect(contexto).toContain('Dia 5 de viagem.');
    expect(contexto).not.toContain('Dia 2 de viagem.');
  });

  it('acha uma sessão antiga pelo nome e não diz que o desconhece', async () => {
    const { contexto, plano } = await pedir('Quem é a Zoraide?');
    expect(contexto).toContain('Conheceram Zoraide');
    expect(contexto.match(/<\/sessoes>/g)).toHaveLength(1);
    expect(plano.desconhecidos).toEqual([]);
  });

  it('não gasta espaço com sessões numa pergunta de regra', async () => {
    expect((await pedir('como funciona a aura?')).contexto).not.toContain('<sessoes>');
  });
});
