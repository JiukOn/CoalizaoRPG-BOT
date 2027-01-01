import type { CombateDaMesa, OrdemDeCombate } from '@coalizao/compartilhado/mensagens.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEP as SEPARADOR, type Comando } from '../src/bot/comando.ts';
import { atacarCmd } from '../src/bot/comandos/dados.ts';
import { iniciativaCmd } from '../src/bot/comandos/iniciativa.ts';
import { painelDaMesa } from '../src/bot/iniciativaDaMesa.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { PainelDeCombate } from '../src/vtt/painel.ts';
import { calado } from './servicosFalsos.ts';

const catalogo = carregarCatalogo();
const mesa: MesaVtt = {
  mesa: 'mesa-de-teste',
  nome: 'Quinta',
  webhookId: '123456',
  webhookToken: 'a'.repeat(60),
  mensagemId: '654321',
  chave: 'A'.repeat(43),
  guildId: 'g1',
  canalId: 'c1',
  criadoPor: 'm',
};
const combate: CombateDaMesa = {
  rodada: 2,
  vez: 0,
  participantes: [
    { nome: 'Ana', heroi: true, resultado: 18, vida: { atual: 7, maxima: 10 }, conta: 'x' },
    { nome: 'Lobo', heroi: false, resultado: 12 },
    { nome: 'Oculto', heroi: false, oculto: true },
  ],
};

let dados: Armazenamento;
beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
  dados.mesas.guardar(mesa);
  dados.mesas.registrarEntrada(mesa.mesa, 'ana', 'Ana', 'x');
});
afterEach(() => {
  dados.fechar();
});

async function usar(
  cmd: Comando,
  sub: string,
  opcoes: Record<string, string | number | boolean> = {},
  o: { mestre?: boolean; aberto?: CombateDaMesa | null; valor?: number; botao?: string } = {},
) {
  const ordens: OrdemDeCombate[] = [];
  const respostas: { flags?: number }[] = [];
  const pegar = (n: string) => opcoes[n] ?? null;
  const guardar = (m: { flags?: number }) => Promise.resolve(respostas.push(m));
  const aberto = o.aberto === undefined ? combate : o.aberto;
  const i = {
    guildId: 'g1',
    channelId: 'c1',
    customId: o.botao ?? '',
    isButton: () => o.botao !== undefined,
    user: { id: 'ana' },
    member: {
      displayName: 'Dana',
      permissions: { has: () => o.mestre ?? true },
      roles: { cache: new Map() },
    },
    options: { getSubcommand: () => sub, getString: pegar, getInteger: pegar, getBoolean: pegar },
    reply: guardar,
    followUp: guardar,
    deferUpdate: () => Promise.resolve(),
  };
  const ligacao = {
    enviar: () => undefined,
    mandarNoCombate: (ordem: OrdemDeCombate) => {
      ordens.push(ordem);
      return Promise.resolve({ texto: 'Feito.', valor: o.valor });
    },
  };
  const s = {
    dados,
    catalogo,
    mesasVtt: { doCanal: () => ({ mesa, ligacao, combate: aberto }) },
  } as unknown as Servicos;
  if (o.botao) await cmd.botoes?.executar(i as never, s);
  else await cmd.executar(i as never, s);
  return { ordens, texto: JSON.stringify(respostas), privado: respostas[0]?.flags !== undefined };
}

describe('iniciativa com a mesa do VTT aberta', () => {
  it('manda dano, efeito e a vez para o VTT, e só mostra a todos o que é de herói', async () => {
    const ana = await usar(iniciativaCmd, 'dano', { alvo: 'ana', valor: 5, tipo: 'fisico' });
    expect(ana.ordens).toEqual([{ acao: 'dano', alvo: 'ana', valor: 5, tipo: 'fisico' }]);
    expect(ana.privado).toBe(false);
    const lobo = await usar(iniciativaCmd, 'cura', { alvo: 'Lobo', valor: 5 });
    expect(lobo.privado).toBe(true);
    const chefe = await usar(iniciativaCmd, 'efeito', { alvo: 'Chefe', efeito: 'Medo' });
    expect(chefe.privado).toBe(true);
    const vez = await usar(iniciativaCmd, 'proximo');
    expect(vez.ordens).toEqual([{ acao: 'proximo', rodada: 2, vez: 0 }]);
    expect(dados.iniciativas.obter('g1', 'c1')).toBeUndefined();
  });

  it('jogador vê a ordem sem segredos e não mexe no combate', async () => {
    const jogador = { mestre: false };
    const { texto } = await usar(iniciativaCmd, 'ver', {}, jogador);
    expect(texto).toContain('7 de 10');
    expect(texto).toContain('Oculto');
    for (const sub of ['proximo', 'dano', 'cura', 'efeito', 'remover', 'encerrar', 'iniciar']) {
      await expect(
        usar(iniciativaCmd, sub, { alvo: 'Lobo', nome: 'Lobo', valor: 1 }, jogador),
        sub,
      ).rejects.toThrow('mestre');
    }
    await expect(usar(iniciativaCmd, 'ver', { detalhes: true }, jogador)).rejects.toThrow('mestre');
    const botao = 'iniciativa|proximo|2|0|vtt'.replaceAll('|', SEPARADOR);
    await expect(usar(iniciativaCmd, '', {}, { ...jogador, botao })).rejects.toThrow('mestre');
    expect((await usar(iniciativaCmd, '', {}, { botao })).ordens).toHaveLength(1);
  });

  it('o ataque usa a defesa do VTT sem mostrar o número', async () => {
    const opcoes = { tipo: 'corpo-a-corpo', combatente: 'Lobo', bônus: 3 };
    const { ordens, texto } = await usar(atacarCmd, '', opcoes, { mestre: false, valor: 987 });
    expect(ordens).toEqual([{ acao: 'defesa', alvo: 'Lobo', atributo: 'FRC' }]);
    expect(texto).not.toContain('987');
  });

  it('um combate que já estava aberto só no Discord continua valendo até terminar', async () => {
    const lobo = { nome: 'Urso', bonus: 0, rolagem: 9, resultado: 9 };
    dados.iniciativas.salvar('g1', 'c1', { participantes: [lobo], turno: 0 });
    expect((await usar(iniciativaCmd, 'ver', {}, { aberto: null })).texto).toContain('Urso');
    expect((await usar(iniciativaCmd, 'ver')).texto).toContain('Ana');
  });
});

describe('painel do combate no canal', () => {
  it('chama quem está na vez uma vez só, edita no mesmo turno e fecha no fim', async () => {
    const chamadas: { metodo: string; url: string; corpo: Record<string, unknown> }[] = [];
    let id = 0;
    const buscar = ((url: string, o: RequestInit) => {
      const corpo = (o.body ? JSON.parse(o.body as string) : {}) as Record<string, unknown>;
      chamadas.push({ metodo: o.method ?? '', url, corpo });
      return Promise.resolve(
        o.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ id: `${++id}` }),
      );
    }) as typeof fetch;
    const painel = new PainelDeCombate({
      mesa,
      log: calado,
      buscar,
      juntarMs: 5,
      desenhar: (c, o) => painelDaMesa(mesa, c, dados.mesas, o),
    });
    const esperar = (n: number) =>
      vi.waitFor(() => {
        expect(chamadas).toHaveLength(n);
      });
    painel.mudar(combate);
    await esperar(1);
    expect(chamadas[0]).toMatchObject({
      metodo: 'POST',
      corpo: { content: '<@ana>, é a sua vez.', allowed_mentions: { users: ['ana'] } },
    });
    painel.mudar({ ...combate, participantes: combate.participantes.slice(0, 2) });
    await esperar(2);
    expect(chamadas[1]).toMatchObject({
      metodo: 'PATCH',
      corpo: { allowed_mentions: { users: [] } },
    });
    painel.mudar({ ...combate, vez: 1 });
    await esperar(4);
    expect(chamadas.slice(2).map((c) => c.metodo)).toEqual(['POST', 'DELETE']);
    expect(chamadas[3]?.url).toMatch(/messages\/1$/);
    painel.mudar(null);
    await esperar(5);
    expect(chamadas[4]).toMatchObject({ metodo: 'PATCH', corpo: { components: [] } });
    painel.parar();
  });

  it('continua na mesma mensagem depois que o bot reinicia', async () => {
    const chamadas: string[] = [];
    const buscar = ((_url: string, o: RequestInit) => {
      chamadas.push(o.method ?? '');
      return Promise.resolve(Response.json({ id: '77' }));
    }) as typeof fetch;
    const abrir = () =>
      new PainelDeCombate({
        mesa,
        log: calado,
        buscar,
        juntarMs: 5,
        desenhar: (c, o) => painelDaMesa(mesa, c, dados.mesas, o),
        anterior: dados.mesas.painel(mesa.mesa),
        lembrar: (p) => {
          dados.mesas.lembrarPainel(mesa.mesa, p);
        },
      });
    const mostrar = async (c: CombateDaMesa | null, esperado: string[]) => {
      const painel = abrir();
      painel.mudar(c);
      await vi.waitFor(() => {
        expect(chamadas).toEqual(esperado);
      });
      painel.parar();
    };
    await mostrar(combate, ['POST']);
    expect(dados.mesas.painel(mesa.mesa)?.id).toBe('77');
    await mostrar(combate, ['POST', 'PATCH']);
    await mostrar(null, ['POST', 'PATCH', 'PATCH']);
    await vi.waitFor(() => {
      expect(dados.mesas.painel(mesa.mesa)).toBeNull();
    });
  });
});
