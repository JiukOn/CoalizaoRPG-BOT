import { ATRIBUTOS } from '../core/atributos.ts';
import { nomesAura, type Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { raiz, termosDe, type BaseConhecimento, type Evento } from './conhecimento.ts';
import type { Plano } from './orquestrador.ts';
import { avaliarRequisitos, possui, situacaoNaFicha } from './requisitos.ts';
import { Vocabulario } from './vocabulario.ts';

/**
 * Especialistas do Oráculo: cada um procura um tipo de informação para a pergunta e devolve um
 * bloco pronto para o prompt (ou null, quando não tem nada a dizer). O orquestrador decide quais
 * chamar e roda todos ao mesmo tempo. Eles são assíncronos para que um especialista possa,
 * no futuro, consultar a planilha, a web ou outro modelo sem mudar o resto.
 */
export interface Especialista {
  nome: string;
  executar(plano: Plano, ctx: ContextoEspecialista): Promise<Bloco | null>;
}

export interface ContextoEspecialista {
  base: BaseConhecimento;
  catalogo: Catalogo;
}

export interface Bloco {
  especialista: string;
  /** Texto já delimitado por uma marcação própria (<regras>, <eventos>…). */
  conteudo: string;
  /** Títulos usados, para registro e depuração. */
  fontes: string[];
}

const LIMITE_CATALOGO = 4_000;
const CORTE_REGRAS = 0.4;
const CORTE_EVENTOS = 0.35;

/** Remove marcadores que poderiam fechar os blocos de dados do prompt. */
export function limpar(texto: string): string {
  return texto
    .replace(
      /<\/?(?:ficha|regras?|eventos?|documento|personage(?:ns|m)|catalogo|linha_do_tempo|sess(?:oes|ao)|orientacao|informacoes)[^>]*>/gi,
      '',
    )
    .trim();
}

/** Ficha em texto compacto, só com o que ajuda o Oráculo. */
export function fichaEmTexto(f: Ficha): string {
  const linhas: string[] = [];
  const campo = (rotulo: string, valor: string | number | null | undefined) => {
    if (valor !== null && valor !== undefined && valor !== '') linhas.push(`${rotulo}: ${valor}`);
  };
  campo('Nome', f.nome ?? f.aba);
  campo('Espécie', f.especie);
  campo('Classe', f.classe);
  campo('Nível', f.nivel);
  campo('XP', f.xp ? `${f.xp.atual}${f.xp.proximo ? `/${f.xp.proximo}` : ''}` : null);
  campo('Dinheiro', f.dinheiro);
  campo('Aura', f.aura);
  campo('Personalidade', f.personalidade);
  campo('Guilda', f.guilda);
  campo('Efeito', f.efeito);
  linhas.push(
    'Atributos (final/bônus): ' +
      ATRIBUTOS.map((a) => `${a} ${f.atributos[a].final}/${f.atributos[a].bonus}`).join(', '),
  );
  campo('Legado', f.legado);
  if (f.habilidades.length) linhas.push(`Habilidades: ${f.habilidades.join('; ')}`);
  const equip = Object.entries(f.equipamento)
    .filter(([, e]) => e?.nome)
    .map(([slot, e]) => `${slot}: ${e?.nome ?? ''}`);
  if (equip.length) linhas.push(`Equipamento: ${equip.join('; ')}`);
  if (f.inventario.length)
    linhas.push(`Inventário: ${f.inventario.map((i) => i.texto).join('; ')}`);
  campo('História', f.historia?.slice(0, 800));
  return limpar(linhas.join('\n'));
}

const palavras = (texto: string) =>
  chaveBusca(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const semPlural = (texto: string, fim: RegExp) => palavras(texto).replace(fim, '$1');

/** Entradas do catálogo citadas na pergunta ou presentes na ficha (habilidades, itens, aura…). */
export function entradasDoCatalogo(catalogo: Catalogo, consulta: string, ficha?: Ficha): string[] {
  const citado = chaveBusca(
    [
      consulta,
      ficha?.aura,
      ficha?.personalidade,
      ficha?.legado,
      ...(ficha?.habilidades ?? []),
      ...Object.values(ficha?.equipamento ?? {}).map((e) => e?.nome),
    ]
      .filter(Boolean)
      .join(' | '),
  );
  const alvo = ` ${palavras(citado)} ${semPlural(citado, /(\w{3,})s\b/g)} ${semPlural(citado, /(\w{3,})es\b/g)} `;
  const cita = (nome: string) => {
    const k = palavras(nome);
    return k.length >= 4 && alvo.includes(` ${k} `);
  };
  return registrosDoCatalogo(catalogo)
    .filter((r) => r.nomes.some(cita))
    .map((r) => r.texto);
}

export function semDescricaoNaFicha(catalogo: Catalogo, ficha: Ficha): string[] {
  const nomes = [ficha.legado, ...ficha.habilidades, ...(ficha.efeito ?? '').split(/[,;/]/)];
  return [
    ...new Set(
      nomes
        .map((n) => limpar(n ?? ''))
        .filter((n) => palavras(n).length >= 4 && !entradasDoCatalogo(catalogo, n).length),
    ),
  ];
}

interface Registro {
  nomes: string[];
  grupo: string;
  texto: string;
  requisitos?: string | null | undefined;
  peculiaridades?: string | null | undefined;
}

const vocabularios = new WeakMap<BaseConhecimento, WeakMap<Catalogo, Vocabulario>>();

export function vocabularioCompleto(base: BaseConhecimento, catalogo: Catalogo): Vocabulario {
  const daBase = vocabularios.get(base) ?? new WeakMap<Catalogo, Vocabulario>();
  vocabularios.set(base, daBase);
  const pronto = daBase.get(catalogo);
  if (pronto) return pronto;
  const novo = new Vocabulario().juntar(base.vocabulario);
  for (const r of registrosDoCatalogo(catalogo))
    novo.acrescentar(r.nomes.join(' '), 5).acrescentar(r.texto);
  daBase.set(catalogo, novo);
  return novo;
}

const registrosPorCatalogo = new WeakMap<Catalogo, Registro[]>();

function registrosDoCatalogo(catalogo: Catalogo): Registro[] {
  const prontos = registrosPorCatalogo.get(catalogo);
  if (prontos) return prontos;
  const registros: Registro[] = [];
  for (const h of catalogo.habilidades.todos) {
    let texto = `Habilidade ${h.tipo} "${h.nome}": ${h.descricao}`;
    if (h.requisitos) texto += ` Requisitos: ${h.requisitos}.`;
    if (h.peculiaridades) texto += ` Peculiaridades: ${h.peculiaridades}.`;
    registros.push({
      nomes: [h.nome],
      grupo: `habilidade ${h.tipo}`,
      texto,
      requisitos: h.requisitos,
      peculiaridades: h.peculiaridades,
    });
  }
  for (const i of catalogo.itens.todos) {
    const descricao = new Set(numerosEPalavras(i.descricao));
    const extras = (
      [
        ['modificação', i.modificacao],
        ['bônus', i.bonus],
        ['dano', i.dano],
        ['defesa', i.defesa],
        ['efeito', i.efeito],
        ['habilidade', i.habilidade],
        ['requisitos', i.requisitos],
        ['distância', i.distancia],
        ['munição', i.municao],
        ['custo', i.custo],
      ] as const
    )
      .filter(([, v]) => v && !numerosEPalavras(v).every((x) => descricao.has(x)))
      .map(([k, v]) => `${k}: ${v ?? ''}`)
      .join('; ');
    registros.push({
      nomes: [i.nome],
      grupo: `item ${i.tipo} ${i.subtipo ?? ''}`,
      texto: `Item (${i.tipo}) "${i.nome}": ${i.descricao}${extras ? ` (${extras})` : ''}`,
      requisitos: i.requisitos,
    });
  }
  for (const a of catalogo.auras.todos)
    registros.push({
      nomes: nomesAura(a.nome),
      grupo: 'aura',
      texto: `Aura "${a.nome}": ${a.descricao}`,
    });
  for (const p of catalogo.personalidades.todos)
    registros.push({
      nomes: [p.nome],
      grupo: 'personalidade',
      texto: `Personalidade "${p.nome}": ${p.descricao}`,
    });
  for (const c of catalogo.classesIniciais.todos)
    registros.push({
      nomes: [c.classe],
      grupo: 'classe',
      texto: `Classe inicial "${c.classe}", habilidade "${c.habilidade_nome}": ${c.habilidade_descricao}`,
    });
  for (const e of catalogo.especiesIniciais.todos)
    registros.push({
      nomes: [e.nome],
      grupo: 'especie',
      texto: `Espécie inicial "${e.nome}": ${e.descricao}`,
    });
  for (const e of catalogo.efeitos.todos) {
    if (!e.descricao) continue;
    registros.push({
      nomes: [e.nome],
      grupo: `efeito ${e.tipo}`,
      texto: `Efeito (${e.tipo}) "${e.nome}": ${e.descricao}`,
    });
  }
  registrosPorCatalogo.set(catalogo, registros);
  return registros;
}

function numerosEPalavras(texto: string): string[] {
  return chaveBusca(texto).match(/[+-]?\d+(?:d\d+)?|[a-z]{3,}/g) ?? [];
}

const CATEGORIAS: readonly [RegExp, RegExp][] = [
  [/^(?:habilidade|legado|mito|poder|poderes)$/, /^habilidade/],
  [/^(?:item|itens?|equipamento|objeto)$/, /^item/],
  [/^arma$/, /^item (?:arma|projetil)/],
  [/^(?:escudo)$/, /^item escudo/],
  [/^(?:vestimenta|roupa|armadura)$/, /^item vestimenta/],
  [/^(?:consumivel|consumivei|pocao|pocoe)$/, /^item consumivel/],
  [/^veneno$/, /^item veneno/],
  [/^aura$/, /^aura/],
  [/^classe$/, /^classe/],
  [/^especie$/, /^especie/],
  [/^efeito$/, /^efeito/],
  [/^personalidade$/, /^personalidade/],
];

const SEM_TEMA = new Set(
  (
    'lista listar liste quanto quanta custa custo preco comprar vender existe existem funciona ' +
    'explique explica melhor posso pegar tipo todo toda tudo jogo rpg coalizao personagem teste ' +
    'dado bonus ponto dano ataque combate turno classe nivel atributo ficha regra faz fazer usar ' +
    'combina combinam devo quero indica recomenda sugere sugira forte bom boa pra meu minha legal novo nova ' +
    'conta conte diga qualquer algum alguma'
  ).split(' '),
);

const SINONIMOS: Readonly<Record<string, readonly string[]>> = {
  cura: ['cura', 'curar', 'restaura', 'recupera', 'regenera'],
  curar: ['cura', 'curar', 'restaura', 'recupera', 'regenera'],
  fogo: ['fogo', 'chama', 'flamejante'],
  gelo: ['gelo', 'frio', 'congelamento'],
};

const CONSULTA_DE_CATALOGO = /^(?:o que (?:faz\w*|e|sao)|list\w+|quais|quanto custa)\b/;

function respondidaPeloCatalogo(plano: Plano, catalogo: Catalogo): boolean {
  if (!CONSULTA_DE_CATALOGO.test(chaveBusca(plano.busca))) return false;
  const categoria = termosDe(plano.busca).some((t) => CATEGORIAS.some(([p]) => p.test(t)));
  return (
    entradasDoCatalogo(catalogo, plano.busca).length > 0 ||
    (categoria && buscarPorTema(catalogo, plano.busca).length > 0)
  );
}

export function buscarPorTema(catalogo: Catalogo, pergunta: string, ficha?: Ficha): string[] {
  const termos = termosDe(pergunta);
  const categorias = CATEGORIAS.filter(([p]) => termos.some((t) => p.test(t)));
  const daPergunta = termos.filter((t) => !SEM_TEMA.has(t) && !CATEGORIAS.some(([p]) => p.test(t)));
  const temas = daPergunta.length
    ? daPergunta
    : termos.includes('habilidade')
      ? termosDe([ficha?.classe, ficha?.especie].filter(Boolean).join(' '))
      : [];
  const registros = registrosDoCatalogo(catalogo).filter(
    (r) => !categorias.length || categorias.some(([, g]) => g.test(chaveBusca(r.grupo))),
  );
  const achados = registros
    .map((r) => {
      const nome = new Set(termosDe(r.nomes.join(' ')).map(raiz));
      const corpo = categorias.length ? new Set(termosDe(`${r.grupo} ${r.texto}`).map(raiz)) : nome;
      const pontos = temas.reduce(
        (n, t) =>
          n +
          (nome.has(raiz(t)) ? 3 : (SINONIMOS[t] ?? [t]).some((s) => corpo.has(raiz(s))) ? 1 : 0),
        0,
      );
      return { r, pontos };
    })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .map((x) => x.r.texto);
  if (achados.length || daPergunta.length || !categorias.length) return achados;
  const todos = registros.map((r) => r.texto);
  return todos.join('').length < LIMITE_CATALOGO - 200 ? todos : [];
}

// ---------------------------------------------------------------------------
// Os especialistas
// ---------------------------------------------------------------------------

function atributosXml(campos: Record<string, string>): string {
  return Object.entries(campos)
    .filter(([, v]) => v)
    .map(([k, v]) => ` ${k}="${v.replace(/"/g, "'")}"`)
    .join('');
}

/** Regras do jogo: os trechos de regra mais parecidos com a pergunta. */
export const especialistaRegras: Especialista = {
  nome: 'regras',
  executar(plano, { base, catalogo }) {
    const historia = plano.foco === 'historia';
    const limite = respondidaPeloCatalogo(plano, catalogo)
      ? 3_000
      : plano.foco !== 'regras'
        ? 6_000
        : 9_000;
    const daFicha = plano.pessoal ? [plano.ficha?.classe, plano.ficha?.especie] : [];
    const consulta = [plano.consulta, ...daFicha].filter(Boolean).join(' ');
    const trechos = base.selecionar(
      consulta,
      plano.acesso,
      limite,
      (t) => !t.id && (!historia || t.tags.includes('mundo')),
      CORTE_REGRAS,
    );
    if (!trechos.length) return Promise.resolve(null);
    const conteudo =
      '<regras>\n' +
      trechos
        .map(
          (t) =>
            `<regra titulo="${t.secao && t.secao !== t.titulo ? `${t.titulo}: ${t.secao}` : t.titulo}">\n${limpar(t.texto)}\n</regra>`,
        )
        .join('\n') +
      '\n</regras>';
    return Promise.resolve({
      especialista: 'regras',
      conteudo,
      fontes: [...new Set(trechos.map((t) => t.titulo))],
    });
  },
};

/** Teto dos eventos inteiros que o cronista manda (≈ 4 mil tokens). */
const LIMITE_EVENTOS = 15_000;

function posicoes(visiveis: readonly Evento[]): Map<string, number> {
  return new Map(visiveis.filter((e) => e.tipo === 'evento').map((e, k) => [e.id, k + 1]));
}

function eventoEmTexto(e: Evento, ordens: ReadonlyMap<string, number>): string {
  const total = ordens.size;
  const ordem = ordens.get(e.id);
  const momento =
    e.tipo === 'evento'
      ? ordem === total
        ? `${ordem}º de ${total}, o momento atual da campanha`
        : `${ordem}º de ${total}`
      : '';
  const marca = e.tipo === 'evento' ? 'evento' : 'documento';
  const quem = e.participantes.length
    ? `Quem aparece: ${e.participantes.map((p) => (p.papel ? `${p.nome} (${p.papel})` : p.nome)).join('; ')}.\n`
    : '';
  return (
    `<${marca}${atributosXml({ titulo: e.titulo, momento, data: e.data, local: e.local })}>\n` +
    `${quem}${limpar(e.texto)}\n</${marca}>`
  );
}

function retratoEmEventos(visiveis: readonly Evento[], nome: string): string[] {
  const presentes = visiveis.filter((e) => e.participantes.some((p) => p.nome === nome));
  const mencoes = (e: Evento) => chaveBusca(e.texto).split(chaveBusca(nome)).length;
  const porMencoes = [...presentes].sort((a, b) => mencoes(b) - mencoes(a));
  const eventos = presentes.filter((e) => e.tipo === 'evento');
  const documento = porMencoes.find((e) => e.tipo === 'documento' && mencoes(e) > 2);
  return [
    ...new Set(
      [eventos[0], documento, eventos.at(-1), ...porMencoes].flatMap((e) => (e ? [e.id] : [])),
    ),
  ];
}

/**
 * Cronista: escolhe os eventos da pergunta e os manda inteiros, em ordem cronológica, com quem
 * aparece em cada um. Se a pergunta fala de "depois", "antes" ou "agora", inclui os vizinhos.
 */
export const especialistaCronista: Especialista = {
  nome: 'cronista',
  executar(plano, { base }) {
    if (plano.foco === 'regras') return Promise.resolve(null);
    const visiveis = base.eventosDo(plano.acesso);
    const soEventos = visiveis.filter((e) => e.tipo === 'evento');
    if (!visiveis.length) return Promise.resolve(null);
    const ordens = posicoes(visiveis);

    // Eventos pela relevância dos trechos (o primeiro trecho de cada arquivo conta).
    const ranking: string[] = [...plano.citados];
    for (const t of base.selecionar(
      plano.consulta,
      plano.acesso,
      60_000,
      (x) => !!x.id,
      CORTE_EVENTOS,
    )) {
      if (t.id && !ranking.includes(t.id)) ranking.push(t.id);
    }
    // O evento mais parecido com a pergunta é a âncora. Com "depois" ou "antes", o cronista
    // manda a âncora e os vizinhos naquela direção, e só isso: outros eventos parecidos, mas de
    // outro momento, confundiriam a ordem.
    const ancora = soEventos.find((e) => e.id === ranking.find((id) => id.startsWith('H')));
    const idx = ancora ? soEventos.indexOf(ancora) : -1;
    const vizinhos = plano.tamanho === 'longa' ? 4 : 3;
    let escolhidos: Set<string>;
    if (plano.direcao === 'depois' && ancora) {
      escolhidos = new Set(soEventos.slice(idx, idx + 1 + vizinhos).map((e) => e.id));
    } else if (plano.direcao === 'antes' && ancora) {
      escolhidos = new Set(soEventos.slice(Math.max(0, idx - vizinhos), idx + 1).map((e) => e.id));
    } else if (plano.direcao === 'agora') {
      escolhidos = new Set(soEventos.slice(-2).map((e) => e.id));
      for (const id of ranking.slice(0, 1)) escolhidos.add(id);
    } else {
      const quem = plano.personagens.slice(0, 2);
      const doPersonagem = quem.flatMap((nome) => retratoEmEventos(visiveis, nome));
      const presentes = ranking.filter((id) =>
        visiveis.find((e) => e.id === id)?.participantes.some((p) => quem.includes(p.nome)),
      );
      const ordem = plano.retrato
        ? [...plano.citados, ...doPersonagem]
        : [...plano.citados, ...presentes, ...ranking];
      escolhidos = new Set([...new Set(ordem)].slice(0, plano.foco === 'historia' ? 3 : 2));
    }
    if (!escolhidos.size) return Promise.resolve(null);

    // Em ordem cronológica, com prioridade para os que vieram pela relevância e pela direção.
    const prioridade = [...escolhidos];
    let usado = 0;
    const cabem = new Set<string>();
    for (const id of prioridade) {
      const e = visiveis.find((x) => x.id === id);
      if (!e) continue;
      const tamanho = e.texto.length + 600;
      if (usado + tamanho > LIMITE_EVENTOS) continue;
      cabem.add(id);
      usado += tamanho;
    }
    const lista = visiveis.filter((e) => cabem.has(e.id));
    if (!lista.length) return Promise.resolve(null);
    return Promise.resolve({
      especialista: 'cronista',
      conteudo: `<eventos>\n${lista.map((e) => eventoEmTexto(e, ordens)).join('\n')}\n</eventos>`,
      fontes: lista.map((e) => e.titulo),
    });
  },
};

/**
 * Personagens: para cada personagem citado, o que ele fez em cada evento, em ordem. Ajuda a
 * responder "e o Ravi?" sem misturar quem fez o quê.
 */
export const especialistaPersonagens: Especialista = {
  nome: 'personagens',
  executar(plano, { base }) {
    if (!plano.personagens.length) return Promise.resolve(null);
    const visiveis = base.eventosDo(plano.acesso);
    const ordens = posicoes(visiveis);
    const fichas: string[] = [];
    for (const nome of plano.personagens.slice(0, 3)) {
      const chave = chaveBusca(nome);
      const linhas = visiveis.flatMap((e) => {
        const p = e.participantes.find((x) => chaveBusca(x.nome) === chave);
        if (!p) return [];
        const quando = e.tipo === 'evento' ? `${ordens.get(e.id)}º de ${ordens.size}` : 'documento';
        return [`- ${e.titulo} (${quando}): ${p.papel || 'aparece'}`];
      });
      if (linhas.length)
        fichas.push(`<personagem nome="${nome}">\n${linhas.join('\n')}\n</personagem>`);
    }
    if (!fichas.length) return Promise.resolve(null);
    return Promise.resolve({
      especialista: 'personagens',
      conteudo:
        '<personagens>\nO que cada personagem citado fez em cada momento da história, em ordem.\n' +
        `${fichas.join('\n')}\n</personagens>`,
      fontes: plano.personagens.slice(0, 3),
    });
  },
};

function nomesDaCategoria(catalogo: Catalogo, pergunta: string): string[] {
  const termos = termosDe(pergunta);
  const categorias = CATEGORIAS.filter(([p]) => termos.some((t) => p.test(t)));
  if (!categorias.length) return [];
  return registrosDoCatalogo(catalogo)
    .filter((r) => categorias.some(([, g]) => g.test(chaveBusca(r.grupo))))
    .map((r) => r.nomes[0] ?? '');
}

function cortarLista(nomes: readonly string[], max: number): string {
  let saida = '';
  let usados = 0;
  for (const n of nomes) {
    if (saida.length + n.length + 2 > max) break;
    saida += `${saida ? ', ' : ''}${n}`;
    usados++;
  }
  return usados < nomes.length ? `${saida} e mais ${nomes.length - usados}` : saida;
}

const PEDE_SUGESTAO =
  /\b(?:posso|consigo|poderia|da (?:pra|para)|pegar|aprender|aprendo|recomend\w*|suger\w*|sugest\w*|indica\w*|combina\w*|devo|deveria|proxim\w+|melhor(?:es)?|vale a pena|escolh\w+|requisitos?|falta\w*)\b/;
const SOBRE_HABILIDADES = /\b(?:habilidades?|poder(?:es)?|magias?|feiticos?)\b/;
const SOBRE_INVENTARIO = /\b(?:inventario|mochila|bolsa|meus itens|itens que (?:eu )?tenho|usar)\b/;
const LIMITE_SUGESTOES = 2_600;

export function habilidadesPossiveis(catalogo: Catalogo, ficha: Ficha, tema = ''): string[] {
  const temas = termosDe(tema)
    .filter(
      (t) => !SEM_TEMA.has(t) && !PEDE_SUGESTAO.test(t) && !CATEGORIAS.some(([p]) => p.test(t)),
    )
    .flatMap((t) => SINONIMOS[t] ?? [t])
    .map(raiz);
  const doTema = (r: Registro) => {
    const corpo = new Set(termosDe(r.texto).map(raiz));
    return temas.some((t) => corpo.has(t));
  };
  const possiveis = registrosDoCatalogo(catalogo).filter(
    (r) => r.grupo.startsWith('habilidade') && !/LEGADO|MITO|DESCEND/.test(r.grupo),
  );
  const comTema = temas.length ? possiveis.filter(doTema) : [];
  return (comTema.length ? comTema : possiveis)
    .flatMap((r) => {
      if (r.nomes.some((n) => possui(ficha, n))) return [];
      const extra = r.peculiaridades ?? '';
      const classe = /^Classe: ([^,]+)/.exec(extra)?.[1];
      const evolucao = /^Evolução de ([^,(]+)/.exec(extra)?.[1];
      const presa = /^(?:Item|Descendência): (.+)/.exec(extra)?.[1];
      if (classe && !possui(ficha, classe)) return [];
      if (evolucao && !possui(ficha, evolucao)) return [];
      if (presa && !possui(ficha, presa)) return [];
      const a = avaliarRequisitos(r.requisitos ?? '', ficha);
      if (a.situacao === 'falta' && a.faltas.length > 1) return [];
      const pontos =
        (classe || evolucao ? 3 : 0) +
        (a.situacao === 'atende' ? (r.requisitos ? 4 : 2) : -a.conferir.length - a.faltas.length);
      return [{ r, pontos }];
    })
    .sort((x, y) => y.pontos - x.pontos)
    .map((x) => comSituacao(x.r, ficha));
}

function comSituacao(r: Registro, ficha: Ficha): string {
  if (r.grupo.startsWith('habilidade') && r.nomes.some((n) => possui(ficha, n)))
    return `${r.texto} [Na ficha: já tem]`;
  const situacao = situacaoNaFicha(r.requisitos, ficha);
  return situacao ? `${r.texto} [Na ficha: ${situacao}]` : r.texto;
}

/** Catálogo: itens, habilidades, auras e efeitos citados na pergunta ou presentes na ficha. */
export const especialistaCatalogo: Especialista = {
  nome: 'catalogo',
  executar(plano, { catalogo }) {
    const pergunta = chaveBusca(plano.busca);
    const citadas = entradasDoCatalogo(catalogo, plano.busca);
    const porTema =
      citadas.length || plano.foco === 'historia'
        ? []
        : buscarPorTema(catalogo, plano.busca, plano.ficha);
    const ficha = plano.pessoal && plano.foco !== 'historia' ? plano.ficha : undefined;
    const inventario =
      ficha && SOBRE_INVENTARIO.test(pergunta)
        ? ficha.inventario.map((i) => i.nome).join(' | ')
        : '';
    const daFicha = ficha ? entradasDoCatalogo(catalogo, inventario, ficha) : [];
    const sugestoes =
      ficha && !citadas.length && SOBRE_HABILIDADES.test(pergunta) && PEDE_SUGESTAO.test(pergunta)
        ? habilidadesPossiveis(catalogo, ficha, plano.busca)
        : [];
    const situacoes = new Map(
      ficha
        ? registrosDoCatalogo(catalogo)
            .filter((r) => r.requisitos)
            .map((r) => [r.texto, comSituacao(r, ficha)])
        : [],
    );
    const nomes = citadas.length || porTema.length ? [] : nomesDaCategoria(catalogo, plano.busca);
    let texto = '';
    let gasto = 0;
    const cabem = sugestoes.filter((l) => (gasto += l.length) <= LIMITE_SUGESTOES);
    if (cabem.length)
      texto += `Habilidades que o jogador ainda não tem, das mais acessíveis para a ficha às mais distantes:\n${cabem.map((l) => `- ${l}\n`).join('')}`;
    for (const linha of new Set([...citadas, ...(cabem.length ? [] : porTema), ...daFicha])) {
      if (texto.length + linha.length > LIMITE_CATALOGO) {
        nomes.push(/"([^"]+)"/.exec(linha)?.[1] ?? '');
        continue;
      }
      texto += `- ${situacoes.get(linha) ?? linha}\n`;
    }
    if (nomes.length) {
      texto += `Outros nomes do catálogo ligados à pergunta, sem detalhes aqui: ${cortarLista(nomes, 1_500)}.\n`;
    }
    if (!texto) return Promise.resolve(null);
    return Promise.resolve({
      especialista: 'catalogo',
      conteudo: `<catalogo>\n${limpar(texto)}\n</catalogo>`,
      fontes: ['catálogo'],
    });
  },
};

export const ESPECIALISTAS: readonly Especialista[] = [
  especialistaRegras,
  especialistaCronista,
  especialistaPersonagens,
  especialistaCatalogo,
];
