import { ordenarModelos, versaoDe } from './ranking.ts';
import {
  ErroProvedor,
  erroDeRede,
  NOME_FALHA,
  nomeModelo,
  MODELOS_RESERVA,
  TENTAR_OUTRO_MODELO,
  type ModeloListado,
  type NomeProvedor,
  type Pedido,
  type Provedor,
  type Resposta,
  type TipoErroProvedor,
} from './tipos.ts';

/**
 * Seleção dinâmica de modelos.
 *
 * Em vez de um modelo fixo, o Oráculo lista os modelos que a chave enxerga, ordena (leves e
 * mais novos primeiro, veja `ranking.ts`) e tenta um por um até algum responder, com tempo
 * limite por tentativa, tempo total e número máximo de tentativas. Modelos que falham ficam
 * "de castigo" por um tempo e vão para o fim da fila nas próximas perguntas.
 */

export interface OpcoesSeletor {
  /** Máximo de modelos tentados por pergunta. */
  tentativas: number;
  /** Tempo limite de cada tentativa. */
  tempoPorTentativaMs: number;
  /** Tempo total de uma pergunta, somando as tentativas. */
  tempoTotalMs: number;
  /** Tempo limite para listar os modelos. */
  tempoListagemMs: number;
  /** Por quanto tempo a lista de modelos vale antes de buscar de novo. */
  validadeListaMs: number;
  /** Castigo de um modelo sobrecarregado, lento ou sem cota. */
  castigoMs: number;
  /** Castigo de um modelo que não existe ou não aceita o pedido. */
  castigoLongoMs: number;
}

export const OPCOES_SELETOR: OpcoesSeletor = {
  tentativas: 5,
  tempoPorTentativaMs: 25_000,
  tempoTotalMs: 90_000,
  tempoListagemMs: 10_000,
  validadeListaMs: 6 * 60 * 60_000,
  castigoMs: 10 * 60_000,
  castigoLongoMs: 6 * 60 * 60_000,
};

/** Falhas que indicam excesso de procura (e não um problema do pedido). */
const CARGA: ReadonlySet<TipoErroProvedor> = new Set(['sobrecarregado', 'tempo-esgotado']);

/** Família + versão principal: "gemini-3.8-flash" → "gemini-3"; "gpt-5.4-nano" → "gpt-5". */
export function geracaoDe(modelo: string): string {
  const familia = /^[a-z]+/i.exec(modelo)?.[0].toLowerCase() ?? modelo;
  return `${familia}-${versaoDe(modelo)[0] ?? '?'}`;
}

/** O que o seletor lembra de uma chave entre perguntas. */
export interface EstadoChave {
  lista?: { ids: string[]; ate: number };
  /** Modelo → até quando fica no fim da fila. */
  castigos: Map<string, number>;
}

/** Estado por chave (identificada por um hash, nunca pela chave em si). */
export class MemoriaModelos {
  private readonly estados = new Map<string, EstadoChave>();
  private readonly maximo: number;

  constructor(maximo = 200) {
    this.maximo = maximo;
  }

  estado(id: string): EstadoChave {
    let e = this.estados.get(id);
    if (!e) {
      if (this.estados.size >= this.maximo) {
        const primeira = this.estados.keys().next().value;
        if (primeira !== undefined) this.estados.delete(primeira);
      }
      e = { castigos: new Map() };
      this.estados.set(id, e);
    }
    return e;
  }
}

export type Listar = (sinal: AbortSignal) => Promise<ModeloListado[]>;
export type CriarModelo = (modelo: string) => Provedor;

/** Uma falha de uma tentativa, para o resumo do erro final. */
export interface FalhaTentativa {
  modelo: string;
  tipo: TipoErroProvedor;
}

/** Escolhe o erro que melhor explica por que nenhuma tentativa deu certo. */
export function resumirFalhas(falhas: readonly FalhaTentativa[]): ErroProvedor {
  const tipos = new Set(falhas.map((f) => f.tipo));
  const detalhe = falhas.length
    ? `tentei ${falhas.map((f) => `${nomeModelo(f.modelo)} (${NOME_FALHA[f.tipo]})`).join(', ')}`
    : undefined;
  const so = (t: TipoErroProvedor) => tipos.size === 1 && tipos.has(t);
  let tipo: TipoErroProvedor = 'sem-modelo';
  if (so('cota')) tipo = 'cota';
  else if (so('modelo-inexistente')) tipo = 'modelo-inexistente';
  else if (tipos.has('sobrecarregado')) tipo = 'sobrecarregado';
  else if (tipos.has('tempo-esgotado')) tipo = 'tempo-esgotado';
  return new ErroProvedor(tipo, undefined, detalhe);
}

export class ProvedorAutomatico implements Provedor {
  readonly nome: NomeProvedor;
  private readonly listar: Listar;
  private readonly criar: CriarModelo;
  private readonly modeloFixo: string | null;
  private readonly estado: EstadoChave;
  private readonly opcoes: OpcoesSeletor;
  private readonly agora: () => number;

  constructor(o: {
    nome: NomeProvedor;
    listar: Listar;
    criar: CriarModelo;
    /** Modelo escolhido pelo servidor: é tentado primeiro, mas outros entram se ele falhar. */
    modeloFixo: string | null;
    estado?: EstadoChave;
    opcoes?: Partial<OpcoesSeletor>;
    agora?: () => number;
  }) {
    this.nome = o.nome;
    this.listar = o.listar;
    this.criar = o.criar;
    this.modeloFixo = o.modeloFixo;
    this.estado = o.estado ?? { castigos: new Map() };
    this.opcoes = { ...OPCOES_SELETOR, ...o.opcoes };
    this.agora = o.agora ?? Date.now;
  }

  /** Modelos disponíveis em ordem de preferência (lista em cache). Chave inválida lança erro. */
  async modelosDisponiveis(): Promise<string[]> {
    const cache = this.estado.lista;
    if (cache && cache.ate > this.agora()) return cache.ids;
    try {
      const lista = await this.listar(AbortSignal.timeout(this.opcoes.tempoListagemMs));
      const ids = ordenarModelos(this.nome, lista);
      if (ids.length) {
        this.estado.lista = { ids, ate: this.agora() + this.opcoes.validadeListaMs };
        return ids;
      }
    } catch (erro) {
      const e = erroDeRede(erro);
      if (e.tipo === 'chave-invalida') throw e;
      // Sem lista (rede, API de listagem fora do ar): segue com os modelos de reserva.
    }
    return [...MODELOS_RESERVA[this.nome]];
  }

  /** Ordem das tentativas: o modelo fixo, depois os livres, depois os de castigo. */
  async candidatos(): Promise<string[]> {
    const ids = await this.modelosDisponiveis();
    const todos = [...new Set([...(this.modeloFixo ? [this.modeloFixo] : []), ...ids])];
    const agora = this.agora();
    const ate = (id: string) => this.estado.castigos.get(id) ?? 0;
    for (const [id, t] of this.estado.castigos) if (t <= agora) this.estado.castigos.delete(id);
    const livres = todos.filter((id) => ate(id) <= agora);
    const castigados = todos.filter((id) => ate(id) > agora).sort((a, b) => ate(a) - ate(b));
    return [...livres, ...castigados];
  }

  private castigar(modelo: string, tipo: TipoErroProvedor): void {
    const longo = tipo === 'modelo-inexistente' || tipo === 'invalido';
    this.estado.castigos.set(
      modelo,
      this.agora() + (longo ? this.opcoes.castigoLongoMs : this.opcoes.castigoMs),
    );
    // Um modelo que sumiu indica que a lista está velha.
    if (tipo === 'modelo-inexistente') delete this.estado.lista;
  }

  async gerar(p: Pedido): Promise<Resposta> {
    const candidatos = await this.candidatos();
    if (!candidatos.length) {
      throw new ErroProvedor(
        'sem-modelo',
        undefined,
        this.nome === 'azure'
          ? 'não achei deployments, informe o nome do deployment no campo modelo'
          : 'a chave não tem modelos de texto disponíveis',
      );
    }
    const inicio = this.agora();
    const falhas: FalhaTentativa[] = [];
    // Quando a geração toda de um provedor está sobrecarregada (ex.: todos os gemini-3.x), os
    // modelos irmãos também falham ou travam. Depois de 2 falhas de carga numa geração, o resto
    // dela vai para o fim da fila e a próxima tentativa já é de outra geração.
    const fila = [...candidatos];
    const cargaPorGeracao = new Map<string, number>();
    while (fila.length && falhas.length < this.opcoes.tentativas) {
      const modelo = fila.shift() ?? '';
      const restante = this.opcoes.tempoTotalMs - (this.agora() - inicio);
      if (restante < 2_000) break;
      const tempo = AbortSignal.timeout(Math.min(this.opcoes.tempoPorTentativaMs, restante));
      const sinal = p.sinal ? AbortSignal.any([p.sinal, tempo]) : tempo;
      try {
        const r = await this.criar(modelo).gerar({ ...p, sinal });
        this.estado.castigos.delete(modelo);
        return { ...r, tentativas: falhas.length + 1 };
      } catch (erro) {
        if (p.sinal?.aborted) throw erroDeRede(erro);
        const e = erroDeRede(erro);
        if (!TENTAR_OUTRO_MODELO.has(e.tipo)) throw e;
        this.castigar(modelo, e.tipo);
        falhas.push({ modelo, tipo: e.tipo });
        if (CARGA.has(e.tipo)) {
          const g = geracaoDe(modelo);
          const n = (cargaPorGeracao.get(g) ?? 0) + 1;
          cargaPorGeracao.set(g, n);
          if (n >= 2) {
            const mesma = fila.filter((m) => geracaoDe(m) === g);
            const outras = fila.filter((m) => geracaoDe(m) !== g);
            fila.splice(0, fila.length, ...outras, ...mesma);
          }
        }
      }
    }
    throw resumirFalhas(falhas);
  }

  /** Confere a chave: listar os modelos não gasta tokens. Com modelo fixo, confere ele também. */
  async testar(): Promise<void> {
    const ids = await this.modelosDisponiveis();
    if (this.modeloFixo) {
      await this.criar(this.modeloFixo).testar();
      return;
    }
    const primeiro = ids[0];
    if (!primeiro) {
      throw new ErroProvedor(
        'sem-modelo',
        undefined,
        this.nome === 'azure'
          ? 'não consegui listar os deployments, informe o nome do deployment no campo modelo'
          : 'a chave não tem modelos de texto disponíveis',
      );
    }
    // A listagem não prova que a chave pode gerar texto; testa o primeiro da fila.
    if (this.nome !== 'google' && this.nome !== 'anthropic') await this.criar(primeiro).testar();
  }
}
