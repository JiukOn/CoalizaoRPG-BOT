import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Comando } from '../src/bot/comando.ts';
import { atacarCmd } from '../src/bot/comandos/dados.ts';
import { iniciativaCmd } from '../src/bot/comandos/iniciativa.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import {
  curar,
  ferir,
  passarVez,
  porEfeito,
  tirarCombatente,
  type Combate,
  type Combatente,
} from '../src/core/combate.ts';
import { lerFicha } from '../src/sheets/parser.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';

const catalogo = carregarCatalogo();
const G = 'g1';
const C = 'c1';
const SEM_MESAS = { doCanal: () => undefined };
const quem = (nome: string, extra: Partial<Combatente> = {}): Combatente => ({
  nome,
  bonus: 0,
  rolagem: 10,
  resultado: 10,
  ...extra,
});
const RAVI = quem('Ravi', { usuarioId: 'u1', defesas: { FRC: 2, RES: 1, DEX: 0 } });
const LOBO = quem('Lobo', { inimigo: true, vida: 10, defesas: { FRC: 37 } });

describe('regras do combate', () => {
  const combate = (...participantes: Combatente[]): Combate => ({
    participantes,
    turno: 0,
    rodada: 1,
  });

  it('a defesa reduz o dano sem deixar negativo, e a cura não passa de zero', () => {
    const c = combate(RAVI);
    expect(ferir(c, RAVI, 1, 2).sofrido).toBe(0);
    const r = ferir(c, RAVI, 7, 2);
    expect(r.total).toBe(5);
    const ferido = r.combate.participantes[0] ?? RAVI;
    expect(curar(r.combate, ferido, 9)).toMatchObject({ curado: 5, total: 0 });
  });

  it('o efeito conta só nos turnos de quem está com ele', () => {
    const c = porEfeito(combate(RAVI, LOBO), LOBO, 'Queimadura', 2);
    if (!c) throw new Error('sem efeito');
    const um = passarVez(c);
    expect(um.combate.participantes[1]?.efeitos).toEqual([{ nome: 'Queimadura', turnos: 2 }]);
    const dois = passarVez(um.combate);
    expect(dois).toMatchObject({ novaRodada: true, acabaram: [], combate: { rodada: 2 } });
    const quatro = passarVez(passarVez(dois.combate).combate);
    expect(quatro.acabaram).toEqual([{ nome: 'Lobo', efeito: 'Queimadura' }]);
    expect(quatro.combate.participantes[1]?.efeitos).toEqual([]);
  });

  it('o efeito posto na própria vez só começa a contar no turno seguinte', () => {
    const c = porEfeito(combate(RAVI), RAVI, 'Medo', 1);
    if (!c) throw new Error('sem efeito');
    const um = passarVez(c);
    expect(um.acabaram).toEqual([]);
    expect(passarVez(um.combate).acabaram).toEqual([{ nome: 'Ravi', efeito: 'Medo' }]);
  });

  it('tirar o último na vez dele começa a rodada seguinte', () => {
    const c = { ...combate(RAVI, LOBO), turno: 1 };
    expect(tirarCombatente(c, LOBO)).toMatchObject({ turno: 0, rodada: 2 });
    expect(tirarCombatente(c, RAVI)).toMatchObject({ turno: 0, rodada: 1 });
  });
});

describe('comandos de combate', () => {
  let dados: Armazenamento;
  beforeEach(() => {
    dados = abrirArmazenamento(':memory:');
    dados.iniciativas.salvar(G, C, { participantes: [LOBO, RAVI], turno: 0 });
  });
  afterEach(() => {
    dados.fechar();
  });

  async function usar(
    cmd: Comando,
    sub: string,
    opcoes: Record<string, string | number | boolean> = {},
    mestre = true,
  ): Promise<string> {
    const respostas: unknown[] = [];
    const pegar = (n: string) => opcoes[n] ?? null;
    const i = {
      guildId: G,
      channelId: C,
      user: { id: 'u1' },
      member: {
        displayName: 'Dana',
        permissions: { has: () => mestre },
        roles: { cache: new Map() },
      },
      options: { getSubcommand: () => sub, getString: pegar, getInteger: pegar, getBoolean: pegar },
      reply: (m: unknown) => Promise.resolve(respostas.push(m)),
    };
    await cmd.executar(i as never, { dados, catalogo, mesasVtt: SEM_MESAS } as unknown as Servicos);
    return JSON.stringify(respostas);
  }

  it('a ordem pública esconde vida e defesa do inimigo, e o detalhe é só do mestre', async () => {
    const publico = await usar(iniciativaCmd, 'ver', {}, false);
    expect(publico).not.toMatch(/37|❤️/);
    await expect(usar(iniciativaCmd, 'ver', { detalhes: true }, false)).rejects.toThrow('mestre');
    const detalhe = await usar(iniciativaCmd, 'ver', { detalhes: true });
    expect(detalhe).toContain('FRC +37');
    expect(detalhe).toContain('"flags":64');
  });

  it('ataca pelo nome sem mostrar o bônus do alvo', async () => {
    const opcoes = { tipo: 'corpo-a-corpo', combatente: 'lobo', bônus: 1 };
    const texto = await usar(atacarCmd, '', opcoes, false);
    expect(texto).toContain('**Lobo** (Força)');
    expect(texto).not.toContain('37 =');
    expect(texto).not.toContain('+37');
    await expect(usar(atacarCmd, '', { ...opcoes, tipo: 'energetico' }, false)).rejects.toThrow(
      'não está na iniciativa',
    );
    await expect(usar(atacarCmd, '', { ...opcoes, alvo: 2 }, false)).rejects.toThrow('só um');
  });

  it('o dano em inimigo é particular, e em jogador aparece para todos', async () => {
    const lobo = await usar(iniciativaCmd, 'dano', { alvo: 'Lobo', valor: 50, tipo: 'fisico' });
    expect(lobo).toContain('"flags":64');
    expect(lobo).toContain('13 de 10');
    const ravi = await usar(iniciativaCmd, 'dano', { alvo: 'Ravi', valor: 5, tipo: 'fisico' });
    expect(ravi).toContain('**3** de dano');
    expect(ravi).not.toContain('"flags"');
    await expect(
      usar(iniciativaCmd, 'dano', { alvo: 'Lobo', valor: 5, tipo: 'energetico' }),
    ).rejects.toThrow('Não sei a defesa');
  });

  it('jogador não anota dano, cura nem efeito', async () => {
    for (const sub of ['dano', 'cura', 'efeito', 'inimigo']) {
      await expect(usar(iniciativaCmd, sub, { alvo: 'Lobo' }, false)).rejects.toThrow(
        'Só o mestre',
      );
    }
  });

  it('chama o jogador da vez e resume o combate no fim', async () => {
    const vez = await usar(iniciativaCmd, 'proximo');
    expect(vez).toContain('<@u1>, é a sua vez.');
    expect(vez).toContain('"users":["u1"]');
    await usar(iniciativaCmd, 'dano', { alvo: 'Ravi', valor: 4, tipo: 'direto' });
    await usar(iniciativaCmd, 'efeito', { alvo: 'Ravi', efeito: 'Sangramento', turnos: 3 });
    const fim = await usar(iniciativaCmd, 'encerrar');
    expect(fim).toContain('4 de dano, Sangramento (3)');
    expect(dados.iniciativas.obter(G, C)).toBeUndefined();
  });

  it('não apaga um combate em andamento ao iniciar outro', async () => {
    await expect(usar(iniciativaCmd, 'iniciar')).rejects.toThrow('Já há um combate');
    expect(dados.iniciativas.obter(G, C)?.participantes).toHaveLength(2);
  });

  it('tirar quem está na vez chama o próximo', async () => {
    expect(await usar(iniciativaCmd, 'remover', { nome: 'Lobo' })).toContain('<@u1>, é a sua vez.');
  });

  it('coloca vários inimigos iguais com nomes diferentes', async () => {
    await usar(iniciativaCmd, 'inimigo', { nome: 'Orc', quantidade: 3, vida: 8 });
    const nomes = dados.iniciativas.obter(G, C)?.participantes.map((p) => p.nome);
    expect(nomes).toEqual(expect.arrayContaining(['Orc', 'Orc 2', 'Orc 3']));
  });
});

describe('botões da iniciativa', () => {
  let dados: Armazenamento;
  beforeEach(() => {
    dados = abrirArmazenamento(':memory:');
    dados.iniciativas.salvar(G, C, { participantes: [LOBO, RAVI], turno: 0 });
  });
  afterEach(() => {
    dados.fechar();
  });

  async function clicar(customId: string, mestre: boolean) {
    const enviados: { como: string; texto: string }[] = [];
    const guardar = (como: string) => (m: unknown) =>
      Promise.resolve(enviados.push({ como, texto: JSON.stringify(m) }));
    const i = {
      guildId: G,
      channelId: C,
      customId,
      user: { id: 'u2' },
      member: {
        permissions: { has: () => mestre },
        roles: { cache: new Map() },
      },
      isButton: () => true,
      deferred: false,
      replied: false,
      update: guardar('update'),
      followUp: guardar('followUp'),
    };
    const ficha = { aba: 'Ling', nome: 'Ling', atributos: lerFicha('Ling', []).atributos };
    const s = {
      dados,
      catalogo,
      fichas: () => ({ buscarFicha: () => Promise.resolve(ficha) }),
    } as unknown as Servicos;
    await iniciativaCmd.botoes?.executar(i as never, s);
    return enviados;
  }

  it('passar a vez chama o jogador e o clique repetido não pula ninguém', async () => {
    const enviados = await clicar('iniciativa|proximo|1|0', true);
    expect(enviados.map((e) => e.como)).toEqual(['update', 'followUp']);
    expect(enviados[1]?.texto).toContain('<@u1>, é a sua vez.');
    await expect(clicar('iniciativa|proximo|1|0', true)).rejects.toThrow('já mudou');
    expect(dados.iniciativas.obter(G, C)?.turno).toBe(1);
  });

  it('jogador não passa a vez, mas entra pelo botão com o próprio personagem', async () => {
    await expect(clicar('iniciativa|proximo|1|0', false)).rejects.toThrow('Só o mestre');
    dados.vinculos.aprovar(G, 'u2', 'Ling', 'm');
    const enviados = await clicar('iniciativa|entrar', false);
    expect(enviados[0]?.texto).toContain('Ling entrou');
    const ling = dados.iniciativas.obter(G, C)?.participantes.find((p) => p.nome === 'Ling');
    expect(ling?.usuarioId).toBe('u2');
  });
});
