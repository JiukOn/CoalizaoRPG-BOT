import Anthropic from '@anthropic-ai/sdk';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { Cofre } from '../src/oraculo/cofre.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { Oraculo } from '../src/oraculo/index.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';
import { ProvedorAnthropic } from '../src/oraculo/provedores/anthropic.ts';
import { ProvedorGoogle } from '../src/oraculo/provedores/google.ts';
import { ErroProvedor, type Mensagem, type Pedido } from '../src/oraculo/provedores/tipos.ts';
import type { ApiPlanilha } from '../src/sheets/cliente.ts';
import { lerFicha } from '../src/sheets/parser.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import { abrirArmazenamento } from '../src/storage/index.ts';

const base = carregarConhecimento();
const catalogo = carregarCatalogo();
const ficha = {
  ...lerFicha('Ravi', []),
  classe: 'Recluso',
  especie: 'Humano',
  aura: 'Caos',
  habilidades: catalogo.habilidades.todos.slice(0, 12).map((h) => h.nome),
};
const montar = (pergunta: string, historico: Mensagem[] = [], comFicha = false) =>
  montarPrompt(base, catalogo, {
    pergunta,
    acesso: 'publico',
    historico,
    ...(comFicha ? { ficha } : {}),
  });

describe('o que o Oráculo recebe para responder', () => {
  const casos: [string, string][] = [
    ['Quanto é o bônus com 15 de força?', 'cada 5'],
    ['Como funciona um teste de furtividade?', 'role 1d20 e adicione o bônus do atributo'],
    ['O que faz a habilidade Mordida?', '"Mordida"'],
    ['Qual o alcance da minha aura?', '6 + Nível'],
    ['Quais itens de cura existem?', 'Chá de Bati'],
    ['lista as habilidades de fogo', '"Onda de Calor"'],
    ['quanto custa uma espada?', '"Espada de Madeira"'],
    ['quais armas existem?', 'Adaga de Aço'],
    ['posso atacar duas vezes no mesmo turno?', 'uma Ação Principal'],
    ['quanto dano dou desarmado?', '1d4 + bônus de Força / 2'],
    ['Me explique como criar um personagem', 'Passo 1'],
    ['como ganho ponto de estilo?', 'interpretar bem o personagem'],
    ['o que faz a modificação Blindado?', 'diminuindo em 1 o dano'],
    ['o que significa ficar envenenado?', '"Envenenado"'],
    ['quem são os Yomunkai?', 'Yomunkai'],
    ['quem matou o Allel?', 'A morte da lacraia e de Alel'],
    ['como é o deserto?', 'deserto'],
    ['meu personagem está sangrando, o que acontece?', '"Sangramento"'],
    ['tem algum veneno no jogo?', 'Item (Veneno)'],
    ['o que é o Livro Antes e Depois?', 'titulo="Documento: Livro Antes e Depois"'],
    ['quais classes existem?', 'Bardo'],
    ['quais espécies posso escolher?', 'Humano'],
  ];
  it.each(casos)('"%s"', async (pergunta, esperado) => {
    for (const comFicha of [false, true]) {
      expect((await montar(pergunta, [], comFicha)).contexto).toContain(esperado);
    }
  });

  it('sugere habilidades da classe de quem pergunta', async () => {
    const r = await montarPrompt(base, catalogo, {
      pergunta: 'Que habilidade combina com a minha classe?',
      acesso: 'publico',
      historico: [],
      ficha: { ...ficha, classe: 'Bardo' },
    });
    expect(r.contexto).toContain('Classe: Bardo');
  });

  it('um cumprimento não leva regras, história nem ficha', async () => {
    const r = await montar('Oi, tudo bem?', [], true);
    expect(r.plano).toMatchObject({ conversa: true, tamanho: 'curta', esforco: 'baixo' });
    expect(r.contexto).not.toMatch(/<(?:regras|eventos|catalogo|informacoes)>/);
    expect(r.sistema).not.toContain('<linha_do_tempo>');
    expect(r.mensagens).toEqual([{ papel: 'usuario', texto: 'Oi, tudo bem?' }]);
  });

  it('pergunta de história não leva as habilidades da ficha', async () => {
    const r = await montar('O que aconteceu depois da guerra dos porcos?', [], true);
    expect(r.contexto).not.toContain('<catalogo>');
  });

  it('a parte fixa é igual entre perguntas do mesmo tipo', async () => {
    const a = await montar('Quem é o Ravi?');
    const b = await montar('quem matou o Allel?');
    expect(a.sistema).toBe(b.sistema);
    expect(a.contexto).not.toBe(b.contexto);
  });

  it('num assunto novo, a conversa antiga vai mais curta', async () => {
    const historico = Array.from({ length: 10 }, (_, k): Mensagem[] => [
      { papel: 'usuario', texto: `pergunta ${k}` },
      { papel: 'assistente', texto: 'palavra '.repeat(200) },
    ]).flat();
    const novo = await montar('Como funciona a movimentação longa em grupo no mapa?', historico);
    expect(novo.plano.continuacao).toBe(false);
    expect(novo.mensagens).toHaveLength(7);
    expect(novo.mensagens[0]?.papel).toBe('usuario');
    expect((await montar('e isso funciona sempre?', historico)).mensagens).toHaveLength(21);
  });
});

const PEDIDO: Pedido = {
  sistema: 'fixo',
  contexto: 'variável',
  mensagens: [{ papel: 'usuario', texto: 'oi' }],
  esforco: 'baixo',
  maxTokens: 100,
};

function buscarFalso(respostas: { status?: number; corpo: unknown }[]) {
  const corpos: Record<string, unknown>[] = [];
  const buscar = ((_: unknown, init?: RequestInit) => {
    corpos.push(JSON.parse(init?.body as string) as Record<string, unknown>);
    const r = respostas.shift();
    return Promise.resolve(
      new Response(JSON.stringify(r?.corpo), {
        status: r?.status ?? 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as typeof fetch;
  return { buscar, corpos };
}

describe('esforço, cache e uso', () => {
  it.each(['claude-haiku-5-5', 'claude-sonnet-5-6'])('%s', async (modelo) => {
    const { buscar, corpos } = buscarFalso([
      {
        corpo: {
          model: modelo,
          content: [{ type: 'text', text: 'ok' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 },
        },
      },
    ]);
    const cliente = new Anthropic({ apiKey: 'K', fetch: buscar, maxRetries: 0 });
    const r = await new ProvedorAnthropic('K', modelo, cliente).gerar(PEDIDO);
    expect(r.uso).toEqual({ entrada: 100, cache: 90, saida: 5 });
    expect(corpos[0]?.output_config).toEqual({ effort: 'low' });
    expect(corpos[0]?.system).toEqual([
      { type: 'text', text: 'fixo', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'variável' },
    ]);
  });

  const resposta = {
    corpo: {
      candidates: [{ content: { parts: [{ text: 'ok' }] } }],
      usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2, thoughtsTokenCount: 3 },
    },
  };
  const config = (c: Record<string, unknown> | undefined) => c?.generationConfig;

  it('Gemini: pede pouco raciocínio só a quem aceita', async () => {
    const { buscar, corpos } = buscarFalso([resposta, resposta, resposta]);
    const r = await new ProvedorGoogle('K', 'gemini-3.8-flash', buscar).gerar(PEDIDO);
    await new ProvedorGoogle('K', 'gemini-2.5-flash', buscar).gerar(PEDIDO);
    await new ProvedorGoogle('K', 'gemini-3.5-flash-lite', buscar).gerar(PEDIDO);
    expect(r.uso).toEqual({ entrada: 7, cache: 0, saida: 5 });
    expect(config(corpos[0])).toEqual({
      maxOutputTokens: 100,
      thinkingConfig: { thinkingLevel: 'low' },
    });
    expect(config(corpos[1])).toEqual({ maxOutputTokens: 100 });
    expect(config(corpos[2])).toEqual({ maxOutputTokens: 100 });
  });

  it('Gemini: se o modelo recusar o nível, repete sem ele e não insiste depois', async () => {
    const recusa = { status: 400, corpo: { error: { message: 'thinking level unsupported' } } };
    const { buscar, corpos } = buscarFalso([recusa, resposta, resposta]);
    const p = new ProvedorGoogle('K', 'gemini-9-teste', buscar);
    expect((await p.gerar(PEDIDO)).texto).toBe('ok');
    await p.gerar(PEDIDO);
    expect(corpos.map((c) => 'thinkingConfig' in (config(c) as object))).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('limites e planilha', () => {
  it('uma pergunta que falhou não gasta a cota do dia', async () => {
    const dados = abrirArmazenamento(':memory:');
    let falhar = true;
    const o = new Oraculo({
      base,
      catalogo,
      dados,
      cofre: new Cofre(dados.db, randomBytes(32)),
      limites: { esperaMs: 0, porDia: 1, maxTokens: 100 },
      fabrica: (nome) => ({
        nome,
        testar: () => Promise.resolve(),
        gerar: () =>
          falhar
            ? Promise.reject(new ErroProvedor('sobrecarregado'))
            : Promise.resolve({ texto: 'ok', cortada: false, modelo: 'm' }),
      }),
    });
    o.guardarChave('u', 'google', { chave: 'k' });
    const p = { guildId: 'g', usuarioId: 'u', texto: 'oi', acesso: 'publico' as const };
    await expect(o.perguntar(p)).rejects.toThrow();
    falhar = false;
    await expect(o.perguntar(p)).resolves.toMatchObject({ texto: 'ok' });
    await expect(o.perguntar(p)).rejects.toThrow(/demais/);
    dados.fechar();
  });

  it('a guilda fica em cache como as fichas', async () => {
    let leituras = 0;
    const api = {
      listarAbas: () => Promise.resolve(['Guilda Polaris']),
      lerIntervalos: () => {
        leituras++;
        return Promise.resolve([[]]);
      },
    } as unknown as ApiPlanilha;
    const repo = new RepositorioFichas(api);
    await repo.buscarGuilda();
    await repo.buscarGuilda('polaris');
    expect(leituras).toBe(1);
  });
});
