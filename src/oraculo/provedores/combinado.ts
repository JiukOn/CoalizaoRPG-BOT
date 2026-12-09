import { resumirFalhas, type FalhaTentativa } from './seletor.ts';
import {
  ErroProvedor,
  NOME_FALHA,
  NOME_PROVEDOR,
  erroDeRede,
  type NomeProvedor,
  type Pedido,
  type Provedor,
  type Resposta,
  type TipoErroProvedor,
} from './tipos.ts';

/**
 * Várias chaves no mesmo servidor.
 *
 * Cada servidor pode cadastrar uma chave de cada provedor (uma, duas ou as três). Cada provedor
 * já troca de modelo sozinho quando um falha (`seletor.ts`); este arquivo decide a ordem entre
 * os provedores e passa para o próximo quando um provedor inteiro não consegue responder.
 */

/**
 * Ordem padrão, quando o servidor não escolhe um preferido: Gemini Flash costuma ter a menor
 * latência e uma cota gratuita; o Claude Haiku vem em seguida; o Azure fica por último porque
 * depende de quais deployments o recurso tem.
 */
export const ORDEM_PADRAO: readonly NomeProvedor[] = ['google', 'anthropic', 'azure'];

export interface OpcoesCombinado {
  /** Tempo total de uma pergunta, somando todos os provedores. */
  tempoTotalMs: number;
}

export const OPCOES_COMBINADO: OpcoesCombinado = { tempoTotalMs: 120_000 };

/** Por quanto tempo um provedor que falhou vai para o fim da fila. */
export function castigoProvedor(tipo: TipoErroProvedor): number {
  switch (tipo) {
    case 'chave-invalida':
    case 'sem-modelo':
    case 'modelo-inexistente':
      return 60 * 60_000;
    case 'cota':
      return 30 * 60_000;
    default:
      return 5 * 60_000;
  }
}

/**
 * Ordem de tentativa: o preferido primeiro, depois a ordem padrão. Um provedor que falhou há
 * pouco vai para o fim (mesmo o preferido), para ninguém esperar por quem está fora do ar.
 */
export function ordenarProvedores(
  configurados: readonly NomeProvedor[],
  preferido: NomeProvedor | null,
  castigos: ReadonlyMap<NomeProvedor, number>,
  agora: number,
): NomeProvedor[] {
  const base = ORDEM_PADRAO.filter((p) => configurados.includes(p));
  const ordem =
    preferido && base.includes(preferido)
      ? [preferido, ...base.filter((p) => p !== preferido)]
      : base;
  const ate = (p: NomeProvedor) => castigos.get(p) ?? 0;
  const livres = ordem.filter((p) => ate(p) <= agora);
  const castigados = ordem.filter((p) => ate(p) > agora).sort((a, b) => ate(a) - ate(b));
  return [...livres, ...castigados];
}

/** Junta as falhas de cada provedor num erro só, com a mensagem mais útil. */
function resumirProvedores(falhas: readonly { erro: ErroProvedor; nome: NomeProvedor }[]) {
  const [primeira] = falhas;
  if (falhas.length === 1 && primeira) return primeira.erro;
  const tipos = new Set(falhas.map((f) => f.erro.tipo));
  const detalhe = `tentei ${falhas.map((f) => `${NOME_PROVEDOR[f.nome]} (${NOME_FALHA[f.erro.tipo]})`).join(', ')}`;
  const [unico] = tipos;
  if (tipos.size === 1 && unico) return new ErroProvedor(unico, undefined, detalhe);
  const lista: FalhaTentativa[] = falhas.map((f) => ({
    modelo: NOME_PROVEDOR[f.nome],
    tipo: f.erro.tipo,
  }));
  return resumirFalhas(lista);
}

/** Tenta os provedores do servidor em ordem até um responder. */
export class ProvedorCombinado {
  readonly provedores: readonly Provedor[];
  private readonly castigos: Map<NomeProvedor, number>;
  private readonly opcoes: OpcoesCombinado;
  private readonly agora: () => number;

  constructor(o: {
    /** Já na ordem de tentativa (veja `ordenarProvedores`). */
    provedores: readonly Provedor[];
    /** Estado compartilhado entre perguntas do mesmo servidor. */
    castigos: Map<NomeProvedor, number>;
    opcoes?: Partial<OpcoesCombinado>;
    agora?: () => number;
  }) {
    this.provedores = o.provedores;
    this.castigos = o.castigos;
    this.opcoes = { ...OPCOES_COMBINADO, ...o.opcoes };
    this.agora = o.agora ?? Date.now;
  }

  get ordem(): NomeProvedor[] {
    return this.provedores.map((p) => p.nome);
  }

  async gerar(p: Pedido): Promise<Resposta> {
    const inicio = this.agora();
    const falhas: { erro: ErroProvedor; nome: NomeProvedor }[] = [];
    for (const provedor of this.provedores) {
      const restante = this.opcoes.tempoTotalMs - (this.agora() - inicio);
      if (restante < 2_000) break;
      const tempo = AbortSignal.timeout(restante);
      const sinal = p.sinal ? AbortSignal.any([p.sinal, tempo]) : tempo;
      try {
        const r = await provedor.gerar({ ...p, sinal });
        this.castigos.delete(provedor.nome);
        return { ...r, provedor: provedor.nome };
      } catch (erro) {
        const e = erroDeRede(erro);
        if (p.sinal?.aborted) throw e;
        // Uma recusa por política não muda trocando de empresa: não vamos procurar quem aceite.
        if (e.tipo === 'recusado') throw e;
        this.castigos.set(provedor.nome, this.agora() + castigoProvedor(e.tipo));
        falhas.push({ erro: e, nome: provedor.nome });
      }
    }
    if (falhas.length === 0) throw new ErroProvedor('tempo-esgotado');
    throw resumirProvedores(falhas);
  }
}
