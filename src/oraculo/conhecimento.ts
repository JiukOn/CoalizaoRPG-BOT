import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chaveBusca } from '../core/text.ts';
import { Vocabulario, traduzirGirias } from './vocabulario.ts';

export type Acesso = 'publico' | 'mestre';

export interface Trecho {
  arquivo: string;
  /** Título do arquivo, sem o ID (o ID é interno e nunca vai para a resposta). */
  titulo: string;
  /** ID cronológico dos arquivos de história (H010, L020…), se houver. */
  id?: string;
  /** Tags do cabeçalho (vocabulário em `knowledge/TAGS.md`). */
  tags: string[];
  acesso: Acesso;
  texto: string;
  secao: string;
  tamanho: number;
  /** Palavras normalizadas do trecho, do título e das palavras-chave do arquivo. */
  termos: Map<string, number>;
  palavrasChave: Set<string>;
}

/** Palavras comuns que não ajudam a achar o assunto. */
const VAZIAS = new Set(
  (
    'a o e de da do das dos em no na nos nas um uma uns umas que se por para com sem como mais ' +
    'menos ao aos as os ou ja nao sim eu voce meu minha seu sua ele ela isso esse essa este esta ' +
    'qual quais quando onde porque pra pro tem ter ser sao foi era muito pode posso devo deve ' +
    'quero sobre entre ate depois antes tambem me te lhe nos vos o que'
  ).split(' '),
);

/**
 * Palavras normalizadas para a busca. O plural vira singular tirando o "s" final ("mortes" →
 * "morte", "guerras" → "guerra"), igual no texto e na pergunta, para casar com as tags.
 */
export function termosDe(texto: string): string[] {
  return chaveBusca(texto)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !VAZIAS.has(t))
    .map((t) => (t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t));
}

export function raiz(termo: string): string {
  const curto = termo.replace(
    /(?:amento|imento|ando|endo|indo|ados?|adas?|idos?|idas?|ar|er|ir|ou|a|e|o)$/,
    '',
  );
  return curto.length >= 5 ? curto : termo;
}

function contar(termos: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of termos.map(raiz)) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

export interface Arquivo {
  titulo: string;
  palavras: string;
  corpo: string;
  /** Todos os campos do cabeçalho (id, resumo, local, personagens, data, fontes, tags…). */
  meta: Record<string, string>;
}

/** Tags do campo `tags:` ("evento, arco-rebeldes, guerra"), sem vazias. */
export function tagsDe(meta: Record<string, string>): string[] {
  return (meta.tags ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Lê o cabeçalho "---\ntitulo: …\npalavras: …\n---". Comentários `<!-- … -->` do corpo são
 * notas para quem edita (divergências entre fontes) e não vão para o Oráculo.
 */
export function lerArquivo(conteudo: string): Arquivo {
  const texto = conteudo.replace(/\r/g, '');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(texto);
  const meta: Record<string, string> = {};
  for (const l of (m?.[1] ?? '').split('\n')) {
    const i = l.indexOf(':');
    if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  const corpo = (m ? (m[2] ?? '') : texto).replace(/<!--[\s\S]*?-->/g, '').trim();
  return { titulo: meta.titulo ?? '', palavras: meta.palavras ?? '', corpo, meta };
}

/** Eventos da campanha (H…) e documentos (L…): letra maiúscula seguida de 3 dígitos. */
export const ID_HISTORIA = /^[HL]\d{3}$/;

/** Quem aparece num evento e o que fez nele. */
export interface Participante {
  nome: string;
  papel: string;
}

/**
 * Lê o campo `personagens:` ("Polaris (vira PK); Ravi (volta com o grupo)"). Aceita também a
 * forma antiga, só com nomes separados por vírgula.
 */
export function participantesDe(campo: string | undefined): Participante[] {
  if (!campo) return [];
  const partes = campo.includes(';') || campo.includes('(') ? campo.split(';') : campo.split(',');
  return partes
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = /^([^(]+?)\s*\((.*)\)\s*$/.exec(p);
      return m ? { nome: (m[1] ?? '').trim(), papel: (m[2] ?? '').trim() } : { nome: p, papel: '' };
    });
}

/** Um evento (H…) ou documento (L…) da história, inteiro e já sem IDs no texto. */
export interface Evento {
  id: string;
  tipo: 'evento' | 'documento';
  /** Posição na cronologia, contando só os eventos (1, 2, 3…); 0 nos documentos. */
  ordem: number;
  titulo: string;
  acesso: Acesso;
  resumo: string;
  local: string;
  data: string;
  participantes: Participante[];
  texto: string;
}

/** Divide o texto em trechos de até `max` caracteres, sem quebrar parágrafos. */
export function dividir(corpo: string, max = 1500): string[] {
  const trechos: string[] = [];
  let atual = '';
  for (const paragrafo of corpo.split(/\n\s*\n/)) {
    const p = paragrafo.trim();
    if (!p) continue;
    if (atual && atual.length + p.length + 2 > max) {
      trechos.push(atual);
      atual = '';
    }
    if (p.length > max) {
      // Parágrafo enorme: corta por frases.
      for (const frase of p.split(/(?<=[.!?])\s+/)) {
        if (atual && atual.length + frase.length + 1 > max) {
          trechos.push(atual);
          atual = '';
        }
        atual = atual ? `${atual} ${frase}` : frase;
      }
    } else {
      atual = atual ? `${atual}\n\n${p}` : p;
    }
  }
  if (atual) trechos.push(atual);
  return trechos;
}

const TITULO_DE_SECAO = /^[^\n.!?]{3,90}:?$/;
const SECAO_PEQUENA = 350;

export function dividirSecoes(corpo: string, max = 1500): { secao: string; texto: string }[] {
  const secoes: { secao: string; texto: string }[] = [];
  for (const paragrafo of corpo.split(/\n\s*\n/)) {
    const p = paragrafo.trim();
    if (!p) continue;
    if (TITULO_DE_SECAO.test(p)) {
      secoes.push({ secao: p.replace(/"/g, '').replace(/[:_\s]+$/, ''), texto: p });
      continue;
    }
    const atual = secoes.at(-1);
    if (atual) atual.texto += `\n\n${p}`;
    else secoes.push({ secao: '', texto: p });
  }
  const juntas: { secao: string; texto: string }[] = [];
  for (const s of secoes) {
    const anterior = juntas.at(-1);
    if (
      anterior &&
      Math.min(anterior.texto.length, s.texto.length) < SECAO_PEQUENA &&
      anterior.texto.length + s.texto.length + 2 <= max
    ) {
      anterior.secao = [anterior.secao, s.secao].filter(Boolean).join('; ');
      anterior.texto += `\n\n${s.texto}`;
    } else juntas.push({ ...s });
  }
  return juntas.flatMap((s) => dividir(s.texto, max).map((texto) => ({ secao: s.secao, texto })));
}

const semDobras = (texto: string) => texto.replace(/([a-z])\1/g, '$1');

const palavrasDe = (texto: string) =>
  chaveBusca(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const PESO_GIRIA = 0.6;
const AJUSTE_TAMANHO = 0.4;
const PESO_MESMA_SECAO = 0.5;

export class BaseConhecimento {
  readonly persona: string;
  readonly trechos: readonly Trecho[];
  /**
   * Uma linha por evento, em ordem cronológica e sem IDs: "9. A Guerra dos Porcos (agosto de
   * 4231): resumo". O último é o momento atual da campanha.
   */
  readonly linhaDoTempo: Partial<Record<Acesso, string>> = {};
  /** Eventos e documentos da história, em ordem (eventos pela cronologia, depois documentos). */
  readonly eventos: readonly Evento[];
  /** Nomes próprios de quem aparece na história, pela chave de busca ("morio" → "Mório"). */
  readonly personagens = new Map<string, string>();
  private readonly personagensPublicos = new Set<string>();
  readonly vocabulario = new Vocabulario();
  private readonly tamanhoMedio: number;
  private readonly titulos = new Map<string, string>();
  private readonly df = new Map<string, number>();

  constructor(persona: string, arquivos: { nome: string; acesso: Acesso; conteudo: string }[]) {
    this.persona = persona.trim();
    const lidos = arquivos.map((a) => {
      const l = lerArquivo(a.conteudo);
      const id = l.meta.id && ID_HISTORIA.test(l.meta.id) ? l.meta.id : undefined;
      if (id) this.titulos.set(id, l.titulo);
      return { ...a, ...l, id };
    });
    const trechos: Trecho[] = [];
    const eventos: Evento[] = [];
    for (const a of lidos) {
      const { titulo, palavras, meta, id } = a;
      const corpo = this.semCodigos(a.corpo);
      const tags = tagsDe(meta);
      const participantes = participantesDe(meta.personagens);
      for (const p of participantes) {
        if (a.acesso === 'publico') this.personagensPublicos.add(chaveBusca(p.nome));
        if (/^\p{Lu}/u.test(p.nome) && !this.personagens.has(chaveBusca(p.nome)))
          this.personagens.set(chaveBusca(p.nome), p.nome);
      }
      const chave = new Set(
        termosDe(
          [titulo, palavras, ...participantes.map((p) => p.nome), meta.local, ...tags]
            .filter(Boolean)
            .join(' '),
        ),
      );
      if (id)
        eventos.push({
          id,
          tipo: id.startsWith('H') ? 'evento' : 'documento',
          ordem: 0,
          titulo,
          acesso: a.acesso,
          resumo: this.semCodigos(meta.resumo ?? ''),
          local: meta.local ?? '',
          data: meta.data ?? '',
          participantes,
          texto: corpo,
        });
      const raizes = new Set([...chave].map(raiz));
      if (a.acesso === 'publico')
        this.vocabulario
          .acrescentar([titulo, palavras, meta.personagens, meta.local].join(' '), 5)
          .acrescentar(corpo);
      const partes = id
        ? dividir(corpo).map((texto) => ({ secao: '', texto }))
        : dividirSecoes(corpo);
      for (const { secao, texto } of partes) {
        const doTexto = termosDe(texto);
        const daSecao = termosDe(secao);
        const termos = contar([...doTexto, ...daSecao, ...daSecao, ...chave, ...chave]);
        trechos.push({
          arquivo: a.nome,
          titulo,
          ...(id ? { id } : {}),
          tags,
          acesso: a.acesso,
          texto,
          secao,
          tamanho: doTexto.length,
          termos,
          palavrasChave: daSecao.length ? new Set([...raizes, ...daSecao.map(raiz)]) : raizes,
        });
      }
    }
    this.trechos = trechos;
    this.tamanhoMedio = trechos.reduce((n, t) => n + t.tamanho, 0) / Math.max(1, trechos.length);
    // H antes de L; dentro de cada letra, pela ordem do ID.
    eventos.sort((x, y) => x.id.localeCompare(y.id));
    let n = 0;
    for (const e of eventos) if (e.tipo === 'evento') e.ordem = ++n;
    this.eventos = eventos;
    const linha = (e: Evento, numero: number) =>
      `${numero}. ${e.titulo}${e.data ? ` (${e.data})` : ''}${e.resumo ? `: ${e.resumo}` : ''}`;
    const publico = this.eventosDo('publico').filter((e) => e.tipo === 'evento');
    if (publico.length)
      this.linhaDoTempo.publico = publico.map((e, k) => linha(e, k + 1)).join('\n');
    const todos = eventos.filter((e) => e.tipo === 'evento');
    if (todos.length) this.linhaDoTempo.mestre = todos.map((e, k) => linha(e, k + 1)).join('\n');
    for (const t of trechos)
      for (const termo of t.termos.keys()) this.df.set(termo, (this.df.get(termo) ?? 0) + 1);
  }

  /** Eventos e documentos que o acesso pode ver, na ordem da história. */
  eventosDo(acesso: Acesso): Evento[] {
    return this.eventos.filter((e) => acesso === 'mestre' || e.acesso === 'publico');
  }

  /**
   * Troca IDs internos (H090, L020) pelo título do evento, para que nunca cheguem ao jogador:
   * "(H130)" vira "(A base da Thanatos)". IDs desconhecidos somem.
   */
  semCodigos(texto: string): string {
    return texto
      .replace(/\s*\(\s*([HL]\d{3})\s*\)/g, (_, id: string) => {
        const t = this.titulos.get(id);
        return t ? ` (${t})` : '';
      })
      .replace(/\b([HL]\d{3})\b/g, (_, id: string) => {
        const t = this.titulos.get(id);
        return t ? `«${t}»` : 'outro evento';
      });
  }

  eventosCitados(texto: string): Evento[] {
    const alvo = ` ${palavrasDe(texto)} `;
    return this.eventos.filter((e) => {
      const titulo = palavrasDe(e.titulo.replace(/^Documento: /, ''));
      return titulo.length > 5 && alvo.includes(` ${titulo} `);
    });
  }

  /** Personagens da história citados no texto, pelo nome, na ordem em que aparecem. */
  personagensCitados(texto: string, acesso: Acesso): string[] {
    const alvo = semDobras(` ${chaveBusca(texto).replace(/[^a-z0-9]+/g, ' ')} `);
    return [...this.personagens]
      .filter(([chave]) => acesso === 'mestre' || this.personagensPublicos.has(chave))
      .map(([chave, nome]) => ({ nome, pos: alvo.indexOf(` ${semDobras(chave)} `) }))
      .filter((x) => x.pos >= 0)
      .sort((a, b) => a.pos - b.pos)
      .map((x) => x.nome);
  }

  /**
   * Escolhe os trechos mais relevantes para a pergunta (pontuação estilo BM25 simplificada),
   * respeitando o acesso e um teto de caracteres. Trechos de jogador nunca incluem `mestre/`.
   */
  selecionar(
    consulta: string,
    acesso: Acesso,
    limiteCaracteres = 9000,
    filtro: (t: Trecho) => boolean = () => true,
    corte = 0,
  ): Trecho[] {
    const termos = new Map(termosDe(consulta).map((t) => [raiz(t), 1]));
    for (const t of termosDe(traduzirGirias(consulta)).map(raiz))
      if (!termos.has(t)) termos.set(t, PESO_GIRIA);
    const n = this.trechos.length;
    const pontuados = this.trechos
      .filter((t) => (acesso === 'mestre' || t.acesso === 'publico') && filtro(t))
      .map((t) => {
        let pontos = 0;
        const norma = 1.2 * (1 - AJUSTE_TAMANHO + (AJUSTE_TAMANHO * t.tamanho) / this.tamanhoMedio);
        for (const [termo, peso] of termos) {
          const f = t.termos.get(termo) ?? 0;
          if (!f) continue;
          const idf = Math.log(1 + n / (this.df.get(termo) ?? 1));
          pontos += peso * idf * ((f * 2.2) / (f + norma));
          if (t.palavrasChave.has(termo)) pontos += peso * idf;
        }
        return { t, pontos };
      })
      .map((x, _, todos) => {
        if (!x.t.secao) return x;
        const irmao = Math.max(
          ...todos
            .filter((y) => y.t.arquivo === x.t.arquivo && y.t.secao === x.t.secao)
            .map((y) => y.pontos),
        );
        return { t: x.t, pontos: Math.max(x.pontos, irmao * PESO_MESMA_SECAO) };
      })
      .filter((x) => x.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos);

    const escolhidos: Trecho[] = [];
    const minimo = (pontuados[0]?.pontos ?? 0) * corte;
    let total = 0;
    for (const { t, pontos } of pontuados) {
      if (pontos < minimo) break;
      if (total + t.texto.length > limiteCaracteres) continue;
      escolhidos.push(t);
      total += t.texto.length;
    }
    return escolhidos;
  }
}

const RAIZ = new URL('../../knowledge/', import.meta.url);

/** Lê os `.md` da pasta e das subpastas (como `public/historia/`), menos os LEIAME. */
function lerPasta(
  acesso: Acesso,
  url: URL,
  rotulo: string,
): { nome: string; acesso: Acesso; conteudo: string }[] {
  let itens: Dirent[];
  try {
    itens = readdirSync(url, { withFileTypes: true });
  } catch {
    return [];
  }
  return itens
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((d) =>
      d.isDirectory()
        ? lerPasta(acesso, new URL(`${d.name}/`, url), `${rotulo}/${d.name}`)
        : d.name.endsWith('.md') && d.name !== 'LEIAME.md'
          ? [
              {
                nome: `${rotulo}/${d.name}`,
                acesso,
                conteudo: readFileSync(new URL(d.name, url), 'utf8'),
              },
            ]
          : [],
    );
}

/**
 * Carrega `knowledge/oraculo.md` e `knowledge/public/` com subpastas (versionados; a história
 * da campanha fica em `public/historia/`, um arquivo por evento) e o conteúdo só do
 * mestre. Este fica fora do repositório público: por padrão em `knowledge/mestre/` (ignorada
 * pelo Git) ou na pasta de `CONHECIMENTO_MESTRE_DIR`. Sem a pasta, o Oráculo funciona sem ele.
 */
export function carregarConhecimento(
  opcoes: { raiz?: URL; pastaMestre?: string | URL } = {},
): BaseConhecimento {
  const raiz = opcoes.raiz ?? RAIZ;
  const mestre =
    opcoes.pastaMestre === undefined
      ? new URL('mestre/', raiz)
      : opcoes.pastaMestre instanceof URL
        ? opcoes.pastaMestre
        : pathToFileURL(resolve(opcoes.pastaMestre) + sep);
  return new BaseConhecimento(readFileSync(new URL('oraculo.md', raiz), 'utf8'), [
    ...lerPasta('publico', new URL('public/', raiz), 'public'),
    ...lerPasta('mestre', mestre, 'mestre'),
  ]);
}
