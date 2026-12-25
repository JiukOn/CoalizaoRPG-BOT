import { describe, expect, it } from 'vitest';
import { ATRIBUTOS, type Atributo } from '../src/core/atributos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import {
  dividirHistoria,
  nomeDeAba,
  validarCriacao,
  type PedidoCriacao,
} from '../src/core/criacao.ts';
import type { Ficha } from '../src/core/ficha.ts';
import { lerParticipantes, proximoTurno } from '../src/core/iniciativa.ts';
import { criarLog } from '../src/core/log.ts';
import { COMANDOS } from '../src/bot/comandos/index.ts';
import { acharItem, CATEGORIAS } from '../src/bot/comandos/catalogo.ts';
import { textoIniciativa } from '../src/bot/comandos/iniciativa.ts';
import { ErroUsuario, mensagemDeErro } from '../src/bot/erros.ts';
import {
  botoesFicha,
  idBotaoFicha,
  lerIdBotaoFicha,
  PAGINAS,
  paginaFicha,
} from '../src/bot/fichaVisual.ts';
import { LimiteUso, papelDe } from '../src/bot/permissoes.ts';
import { extrairPlanilhaId, planilhaDoServidor } from '../src/bot/servicos.ts';
import { paginarLinhas, seguro } from '../src/bot/visual.ts';
import { ErroPlanilha } from '../src/sheets/cliente.ts';
import { ErroEdicao } from '../src/sheets/repositorio.ts';
import type { ConfigServidor } from '../src/storage/servidores.ts';

const catalogo = carregarCatalogo();

describe('comandos', () => {
  it('têm nomes únicos e respeitam os limites do Discord', () => {
    const nomes = COMANDOS.map((c) => c.dados.name);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes.length).toBeLessThanOrEqual(100);
    for (const c of COMANDOS) {
      expect(c.dados.name).toMatch(/^[a-z_-]{1,32}$/);
      expect(c.dados.description.length).toBeLessThanOrEqual(100);
      expect(JSON.stringify(c.dados).length).toBeLessThan(8000);
      for (const o of c.dados.options ?? []) {
        expect(o.description.length).toBeLessThanOrEqual(100);
      }
    }
  });

  it('só funcionam dentro de servidores', () => {
    for (const c of COMANDOS) expect(c.dados.contexts).toEqual([0]);
  });

  it('/configurar exige gerenciar servidor por padrão', () => {
    const cfg = COMANDOS.find((c) => c.dados.name === 'configurar');
    expect(cfg?.dados.default_member_permissions).toBe('32');
  });
});

describe('permissões', () => {
  const config = (c: Partial<ConfigServidor>): ConfigServidor => ({
    guildId: '1',
    planilhaId: null,
    cargoJogador: null,
    cargoMestre: null,
    canalOraculo: null,
    canalAvisos: null,
    provedorIa: null,
    modeloIa: null,
    atualizadoEm: 0,
    ...c,
  });

  it('define o papel por permissão e cargos', () => {
    const membro = (gerencia: boolean, ...cargos: string[]) => ({
      gerenciaServidor: gerencia,
      cargos: new Set(cargos),
    });
    expect(papelDe(membro(true), undefined)).toBe('mestre');
    expect(papelDe(membro(false), undefined)).toBe('jogador');
    expect(papelDe(membro(false, 'm'), config({ cargoMestre: 'm' }))).toBe('mestre');
    expect(papelDe(membro(false), config({ cargoJogador: 'j' }))).toBe('nenhum');
    expect(papelDe(membro(false, 'j'), config({ cargoJogador: 'j' }))).toBe('jogador');
  });

  it('limita o uso por janela de tempo', () => {
    let agora = 0;
    const l = new LimiteUso(2, 1000, () => agora);
    expect(l.usar('u')).toBe(0);
    expect(l.usar('u')).toBe(0);
    expect(l.usar('u')).toBe(1000);
    expect(l.usar('outro')).toBe(0);
    agora = 1001;
    expect(l.usar('u')).toBe(0);
  });
});

describe('servidores e planilhas', () => {
  const ID = '1fL-x5SYB30raidDkOP0k2Ukqx7ZYMQSSxoEXzQlR9Vo';

  it('aceita link ou ID da planilha', () => {
    expect(extrairPlanilhaId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(ID);
    expect(extrairPlanilhaId(ID)).toBe(ID);
    expect(extrairPlanilhaId('https://exemplo.com')).toBeNull();
  });

  it('a planilha do .env só vale para o servidor principal', () => {
    const env = { DISCORD_GUILD_ID: '10', GOOGLE_SHEET_ID: 'padrao' };
    expect(planilhaDoServidor('10', null, env)).toBe('padrao');
    expect(planilhaDoServidor('20', null, env)).toBeNull();
    expect(planilhaDoServidor('20', 'propria', env)).toBe('propria');
    // Sem servidor principal definido, ninguém herda a planilha do grupo.
    expect(planilhaDoServidor('20', null, { GOOGLE_SHEET_ID: 'padrao' })).toBeNull();
  });
});

describe('erros', () => {
  it('mostra mensagens de regra e esconde defeitos', () => {
    expect(mensagemDeErro(new ErroUsuario('x'))).toEqual({ texto: 'x', inesperado: false });
    expect(mensagemDeErro(new ErroEdicao('y')).inesperado).toBe(false);
    expect(mensagemDeErro(new ErroPlanilha('sem-permissao', 'z')).texto).toBe('z');
    const defeito = mensagemDeErro(new TypeError('segredo interno'));
    expect(defeito.inesperado).toBe(true);
    expect(defeito.texto).not.toContain('segredo');
  });
});

describe('log', () => {
  it('oculta campos sensíveis e respeita o nível', () => {
    const linhas: string[] = [];
    const log = criarLog('info', (l) => linhas.push(l));
    log.debug('não aparece');
    log.info('ok', { token: 'abc', apiKey: 'k', guild: '1' });
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).not.toContain('abc');
    expect(JSON.parse(linhas[0] ?? '{}')).toMatchObject({
      msg: 'ok',
      token: '[oculto]',
      apiKey: '[oculto]',
      guild: '1',
    });
  });
});

describe('criação de ficha', () => {
  const pontos = (v: Partial<Record<Atributo, number>>) =>
    Object.fromEntries(ATRIBUTOS.map((a) => [a, v[a] ?? 0])) as Record<Atributo, number>;
  const pedido: PedidoCriacao = {
    nome: 'Ravi  Andarilho',
    idade: 26,
    especie: 'humano/elfo negro',
    classe: catalogo.classesIniciais.todos[0]?.classe ?? '',
    personalidade: catalogo.personalidades.todos[0]?.nome ?? '',
    aura: 'caos',
    historia: 'Nasceu no porto. Virou marinheiro depois da guerra.',
    atributos: pontos({ VIT: 5, DEX: 5, CRM: 5, FRC: 5, INT: 5 }),
  };

  it('normaliza um pedido válido', () => {
    const r = validarCriacao(pedido, catalogo);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ficha).toMatchObject({
      aba: 'Ravi',
      nome: 'Ravi Andarilho',
      especie: 'Humano/Elfo negro',
      aura: 'Caos',
      efeito: null,
      historia: ['Nasceu no porto.', 'Virou marinheiro depois da guerra.'],
    });
  });

  it('lista todos os problemas de uma vez', () => {
    const r = validarCriacao(
      { ...pedido, especie: 'Dragão', aura: 'Nada', efeito: 'xyz', atributos: pontos({ VIT: 6 }) },
      catalogo,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros.join('\n')).toMatch(/espécie/);
    expect(r.erros.join('\n')).toMatch(/aura/);
    expect(r.erros.join('\n')).toMatch(/efeito/);
    expect(r.erros.join('\n')).toMatch(/VIT/);
    expect(r.erros.join('\n')).toMatch(/exatamente 25/);
  });

  it('limpa nomes de aba e divide a história', () => {
    expect(nomeDeAba("D'Ark [x]/ Sombra")).toBe('DArk x Sombra');
    expect(dividirHistoria('Uma frase só')).toEqual(['Uma frase só', '']);
  });
});

describe('iniciativa', () => {
  it('lê listas de participantes', () => {
    expect(lerParticipantes('Lobo +2, Goblin -1; Orc')).toEqual([
      { nome: 'Lobo', bonus: 2 },
      { nome: 'Goblin', bonus: -1 },
      { nome: 'Orc', bonus: 0 },
    ]);
    expect(lerParticipantes('')).toBeNull();
    expect(lerParticipantes(Array.from({ length: 26 }, (_, n) => `M${n}`).join(','))).toBeNull();
  });

  it('avança o turno e volta ao início', () => {
    expect(proximoTurno(0, 3)).toEqual({ turno: 1, novaRodada: false });
    expect(proximoTurno(2, 3)).toEqual({ turno: 0, novaRodada: true });
  });

  it('marca de quem é a vez', () => {
    const t = textoIniciativa({
      participantes: [
        { nome: 'Lobo', bonus: 2, rolagem: 15, resultado: 17 },
        { nome: 'Ravi', bonus: 1, rolagem: 9, resultado: 10 },
      ],
      turno: 1,
    });
    expect(t.split('\n')[1]).toMatch(/^▶️ \*\*Ravi\*\*/);
  });
});

describe('visual da ficha', () => {
  const zero = { multiplo: 1, base: 0, mais: 0, menos: 0, final: 0, bonus: 0 };
  const ficha: Ficha = {
    aba: 'Ravi',
    nome: 'Ravi *Andarilho*',
    apelido: 'Viajante',
    idade: 26,
    nivel: 6,
    xp: { atual: 22, proximo: 120 },
    dinheiro: 100,
    especie: 'Humano',
    personalidade: 'Júbilo',
    fraseDeEfeito: 'Avante!',
    aura: 'Caos',
    guilda: null,
    historia: 'h',
    tendencias: null,
    observacao: null,
    classe: 'Recluso',
    altura: null,
    aniversario: null,
    efeito: null,
    atributos: Object.fromEntries(ATRIBUTOS.map((a) => [a, zero])) as Ficha['atributos'],
    legado: 'Mordida',
    habilidades: Array.from({ length: 60 }, (_, n) => `Habilidade número ${n}`),
    equipamento: {
      cabeca: { nome: 'Chapéu', atributo: '1 DEX', caracteristica: null },
      Bico: { nome: 'Bico', atributo: null, caracteristica: null },
    },
    inventario: Array.from({ length: 35 }, (_, n) => ({
      texto: `Item ${n}`,
      nome: `Item ${n}`,
      quantidade: n,
    })),
    extras: [],
    avisos: [],
  };

  it('todas as páginas cabem no limite de 6000 caracteres do Discord', () => {
    for (const p of PAGINAS) {
      const e = paginaFicha(ficha, p, catalogo).toJSON();
      const total =
        (e.title?.length ?? 0) +
        (e.description?.length ?? 0) +
        (e.footer?.text.length ?? 0) +
        (e.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
      expect(total, p).toBeLessThanOrEqual(6000);
      expect((e.fields ?? []).length).toBeLessThanOrEqual(25);
    }
  });

  it('escapa markdown vindo da planilha', () => {
    expect(paginaFicha(ficha, 'resumo', catalogo).toJSON().title).toContain('Ravi *Andarilho*');
    expect(seguro('*x*')).toBe('\\*x\\*');
  });

  it('codifica e lê os botões de página', () => {
    const id = idBotaoFicha('inventario', 'Ravi|2');
    expect(id && lerIdBotaoFicha(id)).toEqual({ pagina: 'inventario', aba: 'Ravi|2' });
    expect(lerIdBotaoFicha('outro|resumo|x')).toBeNull();
    expect(idBotaoFicha('resumo', 'x'.repeat(100))).toBeNull();
    expect(botoesFicha('x'.repeat(100), 'resumo')).toEqual([]);
    expect(botoesFicha('Ravi', 'resumo')[0]?.components).toHaveLength(PAGINAS.length);
  });

  it('pagina listas longas sem cortar linhas no meio', () => {
    const blocos = paginarLinhas(
      Array.from({ length: 100 }, () => 'x'.repeat(30)),
      100,
    );
    expect(blocos.every((b) => b.length <= 100)).toBe(true);
    expect(blocos.join('\n').split('\n')).toHaveLength(100);
  });
});

describe('consulta', () => {
  it('acha itens por número ou nome', () => {
    const primeiro = catalogo.itens.todos[0];
    expect(acharItem(catalogo, `#${primeiro?.id}`)).toBe(primeiro);
    expect(acharItem(catalogo, String(primeiro?.id))).toBe(primeiro);
    expect(acharItem(catalogo, 'adaga de aco')?.nome).toBe('Adaga de Aço');
    expect(acharItem(catalogo, '#99999')).toBeUndefined();
  });

  it('todas as categorias de /lista têm conteúdo', () => {
    for (const [chave, cat] of Object.entries(CATEGORIAS)) {
      expect(cat.nomes(catalogo).length, chave).toBeGreaterThan(0);
    }
  });
});
