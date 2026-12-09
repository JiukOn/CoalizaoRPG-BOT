import { createHash } from 'node:crypto';
import { listarModelosAnthropic, ProvedorAnthropic } from './anthropic.ts';
import { listarDeploymentsAzure, ProvedorAzure } from './azure.ts';
import { listarModelosGoogle, ProvedorGoogle } from './google.ts';
import { MemoriaModelos, ProvedorAutomatico, type Listar, type OpcoesSeletor } from './seletor.ts';
import { ErroProvedor, type Credenciais, type NomeProvedor, type Provedor } from './tipos.ts';

export * from './tipos.ts';
export {
  castigoProvedor,
  OPCOES_COMBINADO,
  ORDEM_PADRAO,
  ordenarProvedores,
  ProvedorCombinado,
} from './combinado.ts';
export { ordenarModelos } from './ranking.ts';
export {
  MemoriaModelos,
  OPCOES_SELETOR,
  ProvedorAutomatico,
  type OpcoesSeletor,
} from './seletor.ts';

/** O que o seletor lembra (lista de modelos, castigos) vale para o processo todo. */
const MEMORIA = new MemoriaModelos();

/** Adaptador de um modelo específico. */
export function criarProvedorDoModelo(
  nome: NomeProvedor,
  credenciais: Credenciais,
  modelo: string,
): Provedor {
  switch (nome) {
    case 'google':
      return new ProvedorGoogle(credenciais.chave, modelo);
    case 'anthropic':
      return new ProvedorAnthropic(credenciais.chave, modelo);
    case 'azure':
      if (!credenciais.endpoint) {
        throw new ErroProvedor('invalido', undefined, 'informe o endpoint da Azure');
      }
      return new ProvedorAzure(credenciais.chave, credenciais.endpoint, modelo);
  }
}

function listagem(nome: NomeProvedor, c: Credenciais): Listar {
  switch (nome) {
    case 'google':
      return (sinal) => listarModelosGoogle(c.chave, sinal);
    case 'anthropic':
      return (sinal) => listarModelosAnthropic(c.chave, sinal);
    case 'azure':
      return (sinal) =>
        c.endpoint
          ? listarDeploymentsAzure(c.chave, c.endpoint, sinal)
          : Promise.reject(new ErroProvedor('invalido', undefined, 'informe o endpoint da Azure'));
  }
}

/**
 * Cria o provedor do servidor com seleção dinâmica de modelos: lista os modelos da chave,
 * tenta os leves e mais novos primeiro e passa para o próximo quando um falha. Com `modelo`,
 * ele é tentado primeiro. Os prompts são os mesmos para todos.
 */
export function criarProvedor(
  nome: NomeProvedor,
  credenciais: Credenciais,
  modelo: string | null,
  o: { memoria?: MemoriaModelos; opcoes?: Partial<OpcoesSeletor> } = {},
): Provedor {
  const id = createHash('sha256')
    .update(`${nome}|${credenciais.chave}|${credenciais.endpoint ?? ''}`)
    .digest('hex')
    .slice(0, 24);
  return new ProvedorAutomatico({
    nome,
    listar: listagem(nome, credenciais),
    criar: (m) => criarProvedorDoModelo(nome, credenciais, m),
    modeloFixo: modelo,
    estado: (o.memoria ?? MEMORIA).estado(id),
    ...(o.opcoes ? { opcoes: o.opcoes } : {}),
  });
}
