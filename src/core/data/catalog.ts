import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { chaveBusca } from '../text.ts';
import {
  auraSchema,
  classeInicialSchema,
  efeitoInicialSchema,
  efeitoSchema,
  especieInicialSchema,
  habilidadeSchema,
  itemSchema,
  personalidadeSchema,
} from './schemas.ts';

const DATA_DIR = new URL('../../../data/', import.meta.url);

/** Cada arquivo de dados, seu esquema e a chave que precisa ser única dentro dele. */
export const arquivos = {
  auras: { arquivo: 'auras.json', schema: auraSchema, chave: (x: { nome: string }) => x.nome },
  personalidades: {
    arquivo: 'personalidades.json',
    schema: personalidadeSchema,
    chave: (x: { nome: string }) => x.nome,
  },
  efeitosIniciais: {
    arquivo: 'efeitosiniciais.json',
    schema: efeitoInicialSchema,
    chave: (x: { nome: string }) => x.nome,
  },
  especiesIniciais: {
    arquivo: 'especiesiniciais.json',
    schema: especieInicialSchema,
    chave: (x: { nome: string }) => x.nome,
  },
  classesIniciais: {
    arquivo: 'classesiniciais.json',
    schema: classeInicialSchema,
    chave: (x: { classe: string }) => x.classe,
  },
  // Efeitos e habilidades podem repetir o nome em tipos diferentes (ex.: "Fraqueza").
  efeitos: {
    arquivo: 'efeitos.json',
    schema: efeitoSchema,
    chave: (x: { tipo: string; nome: string }) => `${x.tipo}/${x.nome}`,
  },
  habilidades: {
    arquivo: 'habilidades.json',
    schema: habilidadeSchema,
    chave: (x: { tipo: string; nome: string }) => `${x.tipo}/${x.nome}`,
  },
  itens: { arquivo: 'itens.json', schema: itemSchema, chave: (x: { nome: string }) => x.nome },
} as const;

export type NomeArquivo = keyof typeof arquivos;

export interface ProblemaDados {
  arquivo: string;
  mensagem: string;
}

function lerJson(arquivo: string): unknown {
  return JSON.parse(readFileSync(new URL(arquivo, DATA_DIR), 'utf8'));
}

/** Valida um arquivo de dados e devolve a lista de problemas (vazia se estiver tudo certo). */
export function validarArquivo(nome: NomeArquivo): ProblemaDados[] {
  const { arquivo, schema, chave } = arquivos[nome];
  const resultado = z.array(schema).safeParse(lerJson(arquivo));
  if (!resultado.success) {
    return resultado.error.issues.map((issue) => ({
      arquivo,
      mensagem: `[${issue.path.join('.')}] ${issue.message}`,
    }));
  }

  const problemas: ProblemaDados[] = [];
  const vistos = new Map<string, number>();
  resultado.data.forEach((registro, indice) => {
    const k = chaveBusca((chave as (r: typeof registro) => string)(registro));
    const anterior = vistos.get(k);
    if (anterior !== undefined) {
      problemas.push({ arquivo, mensagem: `[${indice}] duplica o registro [${anterior}] ("${k}")` });
    } else {
      vistos.set(k, indice);
    }
  });

  if (nome === 'itens' || nome === 'efeitos') {
    const ids = (resultado.data as { id: number }[]).map((r) => r.id);
    const repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);
    for (const id of new Set(repetidos)) {
      problemas.push({ arquivo, mensagem: `id ${id} repetido` });
    }
  }

  return problemas;
}

export function validarTodos(): ProblemaDados[] {
  return (Object.keys(arquivos) as NomeArquivo[]).flatMap(validarArquivo);
}

/** Pendências de conteúdo que não impedem o uso dos dados, como descrições ainda vazias. */
export function listarPendencias(): ProblemaDados[] {
  const efeitos = z.array(efeitoSchema).parse(lerJson(arquivos.efeitos.arquivo));
  return efeitos
    .filter((e) => e.descricao === '')
    .map((e) => ({
      arquivo: arquivos.efeitos.arquivo,
      mensagem: `efeito ${e.id} "${e.nome}" está sem descrição`,
    }));
}
