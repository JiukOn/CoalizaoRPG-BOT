import type { Campos, Mudanca } from '@coalizao/compartilhado/ficha.ts';
import type { FichasDoBot, MensagemDoBot } from '@coalizao/compartilhado/mensagens.ts';
import {
  comparar,
  decidir,
  memoriaNova,
  recusar,
  type Memoria,
} from '@coalizao/compartilhado/troca.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { descreverRegistro } from '../src/bot/comandos/ficha.ts';
import type { Celula } from '../src/sheets/grade.ts';
import { lerFicha } from '../src/sheets/parser.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { camposDaFicha, planejarEscritas } from '../src/vtt/camposDaPlanilha.ts';
import { FichasDaMesa } from '../src/vtt/fichas.ts';
import { PlanilhaFalsa } from './planilhaFalsa.ts';

const combinada = (combinado: Campos): Memoria => ({ ...memoriaNova(), nova: false, combinado });

describe('comparar as fichas', () => {
  it('na primeira vez pergunta tudo que difere e só preenche o que está vazio no VTT', () => {
    const t = comparar(
      memoriaNova(),
      { nivel: 3, aura: 'Aura do Caos', apelido: 'Lobo', 'item.corda': 'Corda' },
      { nivel: 2, aura: 'Caos', apelido: '' },
    );
    expect(t.duvidas.map((d) => d.campo)).toEqual(['nivel', 'item.corda']);
    expect(t.paraVtt).toEqual([{ campo: 'apelido', de: '', para: 'Lobo' }]);
    expect(t.paraPlanilha).toEqual([]);
    expect(comparar(t.memoria, { nivel: 3 }, { nivel: 2 }).duvidas).toHaveLength(1);
  });

  it('a decisão vale para o lado escolhido, inclusive para apagar', () => {
    const p = { nivel: 3, 'item.corda': 'Corda' };
    const v = { nivel: 2 };
    const { memoria } = comparar(memoriaNova(), p, v);
    const t = comparar(decidir(memoria, p, v, { nivel: 'planilha', 'item.corda': 'vtt' }), p, v);
    expect(t.paraVtt).toEqual([{ campo: 'nivel', de: 2, para: 3 }]);
    expect(t.paraPlanilha).toEqual([{ campo: 'item.corda', de: 'Corda', para: null }]);
    expect(t.duvidas).toEqual([]);
  });

  it('leva a mudança de um lado só e pergunta quando os dois mudaram', () => {
    const m = combinada({ xp: 10, dinheiro: 5, 'item.corda': 'Corda' });
    const t = comparar(
      m,
      { xp: 20, dinheiro: 5, 'item.corda': 'Corda (2)' },
      { xp: 10, dinheiro: 8, 'item.corda': 'Corda (3)', 'item.faca': 'Faca' },
    );
    expect(t.paraVtt).toEqual([{ campo: 'xp', de: 10, para: 20 }]);
    expect(t.paraPlanilha).toEqual([
      { campo: 'dinheiro', de: 5, para: 8 },
      { campo: 'item.faca', de: null, para: 'Faca' },
    ]);
    expect(t.duvidas.map((d) => d.campo)).toEqual(['item.corda']);
  });

  it('não insiste no valor recusado, mas tenta de novo quando ele muda', () => {
    const m = recusar(combinada({ classe: 'Bardo' }), 'classe', {
      lado: 'vtt',
      valor: 'Pirata',
      motivo: 'x',
    });
    expect(comparar(m, { classe: 'Pirata' }, { classe: 'Bardo' }).paraVtt).toEqual([]);
    expect(comparar(m, { classe: 'Monge' }, { classe: 'Bardo' }).paraVtt).toHaveLength(1);
  });

  it('segura uma enxurrada de mudanças para o mestre confirmar', () => {
    const itens = Object.fromEntries(Array.from({ length: 20 }, (_, n) => [`item.i${n}`, `I${n}`]));
    const t = comparar(combinada(itens), itens, {});
    expect(t.paraPlanilha).toEqual([]);
    expect(t.duvidas).toHaveLength(20);
    const escolhas = Object.fromEntries(Object.keys(itens).map((c) => [c, 'vtt' as const]));
    expect(comparar(decidir(t.memoria, itens, {}, escolhas), itens, {}).paraPlanilha).toHaveLength(
      20,
    );
  });
});

async function grade(celulas: Record<string, Celula>) {
  const p = new PlanilhaFalsa().criar('Ana', celulas);
  return { p, g: (await p.lerIntervalos(["'Ana'!A1:N34"]))[0] ?? [] };
}

describe('ler e gravar na planilha', () => {
  it('o que é gravado volta igual na leitura seguinte', async () => {
    const { p, g } = await grade({
      E3: 2,
      E4: '30/40',
      E5: 'dez',
      A29: 'Corda (2)',
      C29: 'Adaga · FRC · Afiada',
      J19: 'Voar',
      K10: 'Lança',
      L10: 'FRC',
      D20: 3,
      E20: 1,
    });
    const antes = camposDaFicha(lerFicha('Ana', g));
    expect(antes).not.toHaveProperty('dinheiro');
    expect(antes).toMatchObject({ 'item.adaga': 'Adaga', 'atributo.DEX.ajuste': 2 });
    const querer: Campos = {
      nivel: 3,
      xp: 5,
      historia: 'Nasceu longe. Voltou cedo.',
      legado: 'Mordida',
      'item.corda': 'Corda (5)',
      'item.adaga': null,
      'item.faca': 'Faca',
      'habilidade.voar': null,
      'habilidade.nadar': 'Nadar',
      'corpo.maoDireita': 'Escudo',
      'atributo.DEX.ajuste': -4,
      'atributo.FRC.base': 6,
    };
    const mudancas: Mudanca[] = Object.entries(querer).map(([campo, para]) => ({
      campo,
      de: antes[campo] ?? null,
      para,
    }));
    const plano = planejarEscritas(g, mudancas);
    expect(plano.recusadas).toEqual([]);
    for (const e of plano.escritas) p.por('Ana', e.celula, e.valor);
    const [depois] = await p.lerIntervalos(["'Ana'!A1:N34"]);
    const lida = camposDaFicha(lerFicha('Ana', depois ?? []));
    for (const [campo, valor] of Object.entries(querer)) expect(lida[campo] ?? null).toBe(valor);
    expect(p.ver('Ana', 'E4')).toBe('5/60');
    expect(p.ver('Ana', 'E5')).toBe('dez');
    expect(p.ver('Ana', 'L10')).toBe('');
    expect([p.ver('Ana', 'D20'), p.ver('Ana', 'E20')]).toEqual([0, 4]);
  });

  it('recusa só o que não cabe', async () => {
    const cheias = Object.fromEntries(
      Array.from({ length: 8 }, (_, n) => [`J${19 + n}`, `H${n}`] as const),
    );
    const { g } = await grade(cheias);
    const plano = planejarEscritas(g, [
      { campo: 'habilidade.voar', de: null, para: 'Voar' },
      { campo: 'dinheiro', de: 0, para: 7 },
    ]);
    expect(plano.recusadas.map((r) => r.campo)).toEqual(['habilidade.voar']);
    expect(plano.escritas).toEqual([{ celula: 'E5', valor: 7 }]);
  });
});

const mesa: MesaVtt = {
  mesa: 'm1',
  nome: 'Quinta',
  webhookId: '1',
  webhookToken: 't',
  mensagemId: '2',
  chave: 'c',
  guildId: 'g1',
  canalId: 'c1',
  criadoPor: 'mestre',
};

describe('troca durante a mesa', () => {
  let dados: Armazenamento;
  let planilha: PlanilhaFalsa;
  let fichas: FichasDaMesa;
  let enviadas: MensagemDoBot[];
  let vtt: Campos;

  const status = () => enviadas.findLast((m): m is FichasDoBot => m.type === 'bot_fichas');
  const contar = () => {
    fichas.receber({ type: 'bot_ficha_atual', heroi: '1', nome: 'Ana', campos: vtt });
  };
  const ligar = async () => {
    fichas.receber({ type: 'bot_ficha_ligar', heroi: '1', nome: 'Ana', aba: 'ana' });
    contar();
    await vi.waitFor(() => {
      expect(dados.fichasVtt.daMesa('m1')[0]?.memoria.nova).toBe(false);
    });
  };

  beforeEach(() => {
    dados = abrirArmazenamento(':memory:');
    dados.mesas.guardar(mesa);
    planilha = new PlanilhaFalsa().criar('Ana', { E5: 10, A29: 'Corda' }).criar('Bia');
    enviadas = [];
    vtt = { dinheiro: 10, 'item.corda': 'Corda' };
    fichas = new FichasDaMesa({
      mesa,
      pares: dados.fichasVtt,
      auditoria: dados.auditoria,
      log: {
        debug: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      },
      repositorio: () => new RepositorioFichas(planilha),
      lerMs: 25,
      juntarMs: 5,
      enviar: (m) => {
        enviadas.push(m);
        if (m.type !== 'bot_ficha_mudar') return;
        for (const { campo, para } of m.mudancas) vtt = { ...vtt, [campo]: para };
        contar();
      },
    });
    fichas.mudar({ mestre: true });
  });
  afterEach(() => {
    fichas.parar();
    dados.fechar();
  });

  it('desligada, não lê ficha nem grava nada', async () => {
    contar();
    await new Promise((r) => setTimeout(r, 80));
    expect(status()).toMatchObject({ abas: ['Ana', 'Bia'], ligadas: [] });
    expect(planilha.leituras).toBe(0);
    expect(planilha.gravacoes).toBe(0);
  });

  it('leva mudanças nos dois sentidos, com histórico e sem ficar repetindo', async () => {
    await ligar();
    expect(planilha.gravacoes).toBe(0);

    planilha.por('Ana', 'E5', 25);
    await vi.waitFor(() => {
      expect(vtt.dinheiro).toBe(25);
    });

    vtt = { ...vtt, dinheiro: 20, 'item.corda': 'Corda (3)' };
    contar();
    await vi.waitFor(() => {
      expect(planilha.ver('Ana', 'E5')).toBe(20);
      expect(planilha.ver('Ana', 'A29')).toBe('Corda (3)');
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(planilha.gravacoes).toBe(1);
    const registro = dados.auditoria.recentes('g1', 1, 'Ana')[0];
    expect(registro && descreverRegistro(registro)).toContain('Dinheiro de "25" para "20"');
  });

  it('uma mudança feita com o VTT fechado chega quando ele volta', async () => {
    await ligar();
    fichas.mudar(null);
    planilha.por('Ana', 'E5', 99);
    vtt = { ...vtt, 'item.faca': 'Faca' };
    fichas.mudar({ mestre: true });
    contar();
    await vi.waitFor(() => {
      expect(vtt.dinheiro).toBe(99);
      expect(planilha.ver('Ana', 'C29')).toBe('Faca');
    });
  });

  it('se os dois mudam o mesmo campo, espera o mestre decidir', async () => {
    await ligar();
    fichas.mudar(null);
    planilha.por('Ana', 'E5', 30);
    vtt = { ...vtt, dinheiro: 40 };
    fichas.mudar({ mestre: true });
    contar();
    await vi.waitFor(() => {
      expect(status()?.ligadas[0]?.duvidas).toEqual([{ campo: 'dinheiro', planilha: 30, vtt: 40 }]);
    });
    expect(planilha.gravacoes).toBe(0);
    fichas.receber({ type: 'bot_ficha_decidir', heroi: '1', escolhas: { dinheiro: 'vtt' } });
    await vi.waitFor(() => {
      expect(planilha.ver('Ana', 'E5')).toBe(40);
      expect(status()?.ligadas[0]?.duvidas).toEqual([]);
    });
  });

  it('para se a aba mudou de formato, sumiu ou o herói é outro', async () => {
    await ligar();
    planilha.por('Ana', 'A28', 'Mochila');
    vtt = { ...vtt, dinheiro: 1 };
    contar();
    await vi.waitFor(() => {
      expect(status()?.ligadas[0]?.problema).toContain('mudou de formato');
    });
    planilha.abas.delete('Ana');
    await vi.waitFor(() => {
      expect(status()?.ligadas[0]?.problema).toContain('Não encontrei');
    });
    planilha.criar('Ana', { E5: 10 });
    fichas.receber({ type: 'bot_ficha_atual', heroi: '1', nome: 'Zed', campos: { dinheiro: 1 } });
    await vi.waitFor(() => {
      expect(status()?.ligadas[0]?.problema).toContain('se chamava');
    });
    expect(planilha.gravacoes).toBe(0);
  });
});
