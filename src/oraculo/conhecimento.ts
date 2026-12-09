import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chaveBusca } from '../core/text.ts';

export type Acesso = 'publico' | 'mestre';

export interface Trecho {
  arquivo: string;
  /** Título do arquivo; nos arquivos de história vem com o ID na frente ("H090 · …"). */
  titulo: string;
  /** ID cronológico dos arquivos de história (H010, L020…), se houver. */
  id?: string;
  /** Tags do cabeçalho (vocabulário em `knowledge/TAGS.md`). */
  tags: string[];
  acesso: Acesso;
  texto: string;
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

function contar(termos: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of termos) m.set(t, (m.get(t) ?? 0) + 1);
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

export class BaseConhecimento {
  readonly persona: string;
  readonly trechos: readonly Trecho[];
  /** Uma linha por evento (H…), em ordem cronológica: "H010 · Título: resumo". */
  readonly linhaDoTempo: Partial<Record<Acesso, string>> = {};
  private readonly df = new Map<string, number>();

  constructor(persona: string, arquivos: { nome: string; acesso: Acesso; conteudo: string }[]) {
    this.persona = persona.trim();
    const trechos: Trecho[] = [];
    const eventos: { id: string; acesso: Acesso; linha: string }[] = [];
    for (const a of arquivos) {
      const { titulo, palavras, corpo, meta } = lerArquivo(a.conteudo);
      const id = meta.id && ID_HISTORIA.test(meta.id) ? meta.id : undefined;
      const rotulo = id ? `${id} · ${titulo}` : titulo;
      const tags = tagsDe(meta);
      const chave = new Set(
        termosDe(
          [titulo, palavras, meta.personagens, meta.local, ...tags].filter(Boolean).join(' '),
        ),
      );
      if (id?.startsWith('H'))
        eventos.push({
          id,
          acesso: a.acesso,
          linha: `${rotulo}${meta.resumo ? `: ${meta.resumo}` : ''}`,
        });
      for (const texto of dividir(corpo)) {
        const termos = contar([...termosDe(texto), ...chave, ...chave]);
        trechos.push({
          arquivo: a.nome,
          titulo: rotulo,
          ...(id ? { id } : {}),
          tags,
          acesso: a.acesso,
          texto,
          termos,
          palavrasChave: chave,
        });
      }
    }
    this.trechos = trechos;
    eventos.sort((x, y) => x.id.localeCompare(y.id));
    const publico = eventos.filter((e) => e.acesso === 'publico').map((e) => e.linha);
    if (publico.length) this.linhaDoTempo.publico = publico.join('\n');
    if (eventos.length) this.linhaDoTempo.mestre = eventos.map((e) => e.linha).join('\n');
    for (const t of trechos)
      for (const termo of t.termos.keys()) this.df.set(termo, (this.df.get(termo) ?? 0) + 1);
  }

  /**
   * Escolhe os trechos mais relevantes para a pergunta (pontuação estilo BM25 simplificada),
   * respeitando o acesso e um teto de caracteres. Trechos de jogador nunca incluem `mestre/`.
   */
  selecionar(consulta: string, acesso: Acesso, limiteCaracteres = 9000): Trecho[] {
    const termos = [...new Set(termosDe(consulta))];
    const n = this.trechos.length;
    const pontuados = this.trechos
      .filter((t) => acesso === 'mestre' || t.acesso === 'publico')
      .map((t) => {
        let pontos = 0;
        for (const termo of termos) {
          const f = t.termos.get(termo) ?? 0;
          if (!f) continue;
          const idf = Math.log(1 + n / (this.df.get(termo) ?? 1));
          pontos += idf * ((f * 2.2) / (f + 1.2));
          if (t.palavrasChave.has(termo)) pontos += idf;
        }
        return { t, pontos };
      })
      .filter((x) => x.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos);

    const escolhidos: Trecho[] = [];
    let total = 0;
    for (const { t } of pontuados) {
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
