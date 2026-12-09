import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  auraSchema,
  classeInicialSchema,
  efeitoInicialSchema,
  efeitoSchema,
  especieInicialSchema,
  habilidadeSchema,
  itemSchema,
  personalidadeSchema,
  type Aura,
  type ClasseInicial,
  type Efeito,
  type EfeitoInicial,
  type EspecieInicial,
  type Habilidade,
  type Item,
  type Personalidade,
} from './data/schemas.ts';
import { chaveBusca } from './text.ts';

/** Índice de busca por nome, tolerante a acentos, caixa e espaços. */
export class Indice<T> {
  readonly todos: readonly T[];
  private readonly porChave = new Map<string, T[]>();
  private readonly chaves: { chave: string; item: T }[] = [];

  constructor(itens: readonly T[], nomes: (item: T) => string[]) {
    this.todos = itens;
    for (const item of itens) {
      for (const nome of nomes(item)) {
        const chave = chaveBusca(nome);
        const lista = this.porChave.get(chave) ?? [];
        if (!lista.includes(item)) lista.push(item);
        this.porChave.set(chave, lista);
        this.chaves.push({ chave, item });
      }
    }
  }

  /** Todos os registros com exatamente esse nome (pode haver mais de um, em tipos diferentes). */
  exatos(nome: string): T[] {
    return this.porChave.get(chaveBusca(nome)) ?? [];
  }

  /** O registro com esse nome, se for único. */
  exato(nome: string): T | undefined {
    const lista = this.exatos(nome);
    return lista.length === 1 ? lista[0] : undefined;
  }

  /** Sugestões para autocompletar: primeiro os que começam com o termo, depois os que o contêm. */
  sugerir(termo: string, limite = 25): T[] {
    const t = chaveBusca(termo);
    const comeca: T[] = [];
    const contem: T[] = [];
    for (const { chave, item } of this.chaves) {
      if (comeca.includes(item) || contem.includes(item)) continue;
      if (chave.startsWith(t)) comeca.push(item);
      else if (chave.includes(t)) contem.push(item);
    }
    return [...comeca, ...contem].slice(0, limite);
  }
}

const PREFIXO_AURA = /^aura (?:do\(a\)|do|da|de|dos|das) /i;

/** "Aura do Caos" também pode ser encontrada como "Caos". */
export function nomesAura(nome: string): string[] {
  const curto = nome.replace(PREFIXO_AURA, '');
  return curto === nome ? [nome] : [nome, curto];
}

export interface Catalogo {
  auras: Indice<Aura>;
  personalidades: Indice<Personalidade>;
  efeitosIniciais: Indice<EfeitoInicial>;
  especiesIniciais: Indice<EspecieInicial>;
  classesIniciais: Indice<ClasseInicial>;
  efeitos: Indice<Efeito>;
  habilidades: Indice<Habilidade>;
  itens: Indice<Item>;
  itemPorId(id: number): Item | undefined;
}

const DATA_DIR = new URL('../../data/', import.meta.url);

function ler<T>(arquivo: string, schema: z.ZodType<T>): T[] {
  const bruto: unknown = JSON.parse(readFileSync(new URL(arquivo, DATA_DIR), 'utf8'));
  return z.array(schema).parse(bruto);
}

/** Carrega e valida todos os dados do jogo. Lança erro se algum arquivo estiver inválido. */
export function carregarCatalogo(): Catalogo {
  const itens = ler('itens.json', itemSchema);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const nome = (x: { nome: string }) => [x.nome];
  return {
    auras: new Indice(ler('auras.json', auraSchema), (a) => nomesAura(a.nome)),
    personalidades: new Indice(ler('personalidades.json', personalidadeSchema), nome),
    efeitosIniciais: new Indice(ler('efeitosiniciais.json', efeitoInicialSchema), nome),
    especiesIniciais: new Indice(ler('especiesiniciais.json', especieInicialSchema), nome),
    classesIniciais: new Indice(ler('classesiniciais.json', classeInicialSchema), (c) => [
      c.classe,
    ]),
    efeitos: new Indice(ler('efeitos.json', efeitoSchema), nome),
    habilidades: new Indice(ler('habilidades.json', habilidadeSchema), nome),
    itens: new Indice(itens, nome),
    itemPorId: (id) => porId.get(id),
  };
}

/**
 * Lê "Humano" ou um híbrido "Humano/Elfo" e devolve os nomes oficiais das espécies,
 * ou `null` se alguma parte não existir.
 */
export function resolverEspecie(catalogo: Catalogo, texto: string): string | null {
  const partes = texto.split('/').map((p) => p.trim());
  if (partes.length > 2 || partes.some((p) => p === '')) return null;
  const nomes: string[] = [];
  for (const parte of partes) {
    const especie = catalogo.especiesIniciais.exato(parte);
    if (!especie) return null;
    nomes.push(especie.nome);
  }
  return nomes.join('/');
}
