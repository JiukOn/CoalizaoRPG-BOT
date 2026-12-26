import { ATRIBUTOS, type Atributo } from '../core/atributos.ts';
import type { FichaNova } from '../core/criacao.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { CacheTemporario } from './cache.ts';
import { ErroPlanilha, type ApiPlanilha } from './cliente.ts';
import { ErroEdicao, type Edicao, type Escrita } from './edicoes.ts';
import { enderecoA1, intervalo, texto, type Grade } from './grade.ts';
import { lerGuilda, type Guilda } from './guilda.ts';
import {
  ABA_MODELO,
  ATRIBUTOS_TABELA,
  CAMPOS_PRINCIPAL,
  INTERVALO_ABA,
  PREFIXO_ABA_GUILDA,
  type CampoPrincipal,
  type ColunaAtributoEditavel,
  type Permissao,
  type PosicaoCampo,
} from './layout.ts';
import { lerFicha } from './parser.ts';

export const TAMANHO_MAXIMO_TEXTO = 500;
const TTL_ABAS_MS = 5 * 60_000;
const TOLERANCIA_ABAS_MS = 12 * 60 * 60_000;
const ABAS_RECENTES_MS = 30_000;
const INTERVALO_GUILDA = 'A1:Z100';

export { ErroEdicao };

export type Papel = 'jogador' | 'mestre';

export function podeEditar(permissao: Permissao, papel: Papel): boolean {
  if (permissao === 'ninguem') return false;
  return papel === 'mestre' || permissao === 'jogador';
}

/** Limpa o texto digitado: tira caracteres de controle, junta espaços e limita o tamanho. */
export function limparTexto(valor: string): string {
  const limpo = valor
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpo === '') throw new ErroEdicao('O valor não pode ficar vazio.');
  if (limpo.length > TAMANHO_MAXIMO_TEXTO) {
    throw new ErroEdicao(`O texto pode ter no máximo ${TAMANHO_MAXIMO_TEXTO} caracteres.`);
  }
  return limpo;
}

/** Converte e valida o valor digitado conforme o tipo do campo. */
export function prepararValor(pos: PosicaoCampo, entrada: string): string | number {
  const valor = limparTexto(entrada);
  switch (pos.tipo) {
    case 'texto':
      return valor;
    case 'inteiro': {
      if (!/^-?\d+$/.test(valor)) throw new ErroEdicao('Digite um número inteiro.');
      const n = Number(valor);
      if (n < 0 || n > 1_000_000_000)
        throw new ErroEdicao('Esse número está fora do permitido. Use um valor de 0 a 1 bilhão.');
      return n;
    }
    case 'xp': {
      const m = /^(\d{1,7})\s*\/\s*(\d{1,7})$/.exec(valor);
      if (!m) throw new ErroEdicao('Use o formato atual/próximo, como 22/120.');
      return `${m[1]}/${m[2]}`;
    }
    case 'data': {
      const m = /^(\d{1,2})\/(\d{1,2})$/.exec(valor);
      const dia = Number(m?.[1]);
      const mes = Number(m?.[2]);
      if (!m || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
        throw new ErroEdicao('Use o formato dia/mês, como 07/03.');
      }
      return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
    }
  }
}

export interface ValidacaoAba {
  aba: string;
  avisos: string[];
}

export interface OpcoesRepositorio {
  ttlFichaMs?: number;
  ttlAbasMs?: number;
  agora?: () => number;
}

/** Acesso às fichas e guildas da planilha, com cache e escrita restrita aos campos permitidos. */
export class RepositorioFichas {
  private readonly api: ApiPlanilha;
  private readonly cacheFichas: CacheTemporario<Ficha>;
  private readonly cacheGuildas: CacheTemporario<Guilda>;
  private readonly cacheAbas: CacheTemporario<string[]>;
  private readonly filas = new Map<string, Promise<unknown>>();

  constructor(api: ApiPlanilha, opcoes: OpcoesRepositorio = {}) {
    this.api = api;
    this.cacheFichas = new CacheTemporario(opcoes.ttlFichaMs ?? 45_000);
    this.cacheGuildas = new CacheTemporario(opcoes.ttlFichaMs ?? 45_000);
    this.cacheAbas = new CacheTemporario(
      opcoes.ttlAbasMs ?? TTL_ABAS_MS,
      opcoes.agora,
      TOLERANCIA_ABAS_MS,
    );
  }

  private abas(): Promise<string[]> {
    return this.cacheAbas.obter('abas', () => this.api.listarAbas());
  }

  private async procurar<T>(achar: (abas: string[]) => T | undefined): Promise<T | undefined> {
    const achado = achar(await this.abas());
    if (achado !== undefined || this.cacheAbas.idade('abas') < ABAS_RECENTES_MS) return achado;
    this.cacheAbas.invalidar();
    return achar(await this.abas());
  }

  async aquecer(): Promise<void> {
    await this.abas();
  }

  /** Abas de personagem: todas, menos a "Base" e as de guilda. */
  async listarPersonagens(): Promise<string[]> {
    return (await this.abas()).filter((a) => ehAbaPersonagem(a));
  }

  async listarGuildas(): Promise<string[]> {
    return (await this.abas()).filter((a) => ehAbaGuilda(a));
  }

  /** Encontra a aba pelo nome, sem diferenciar acento e caixa. */
  async encontrarAba(nome: string): Promise<string | undefined> {
    const chave = chaveBusca(nome);
    return this.procurar((abas) => abas.find((a) => ehAbaPersonagem(a) && chaveBusca(a) === chave));
  }

  /**
   * Cria a aba de um personagem novo copiando a "Base" e preenchendo os campos iniciais.
   * Se já existir uma aba com o mesmo nome, acrescenta " 2", " 3"…; devolve o nome usado.
   */
  async criarFicha(ficha: FichaNova): Promise<string> {
    this.cacheAbas.invalidar();
    const existentes = new Set((await this.abas()).map(chaveBusca));
    let aba = ficha.aba;
    for (let n = 2; existentes.has(chaveBusca(aba)); n++) aba = `${ficha.aba} ${n}`;

    const criada = await this.api.duplicarAba(ABA_MODELO, aba);
    this.cacheAbas.invalidar();

    const c = CAMPOS_PRINCIPAL;
    const em = (pos: { coluna: string; linha: number }) =>
      intervalo(aba, enderecoA1(pos.coluna, pos.linha));
    const valores: { intervalo: string; valor: string | number }[] = [
      { intervalo: em(c.nome.valor), valor: ficha.nome },
      { intervalo: em(c.idade.valor), valor: ficha.idade },
      { intervalo: em(c.especie.valor), valor: ficha.especie },
      { intervalo: em(c.personalidade.valor), valor: ficha.personalidade },
      { intervalo: em(c.aura.valor), valor: ficha.aura },
      { intervalo: em(c.classe.valor), valor: ficha.classe },
      { intervalo: em(c.historia1.valor), valor: ficha.historia[0] },
      { intervalo: em(c.historia2.valor), valor: ficha.historia[1] },
    ];
    if (ficha.efeito) valores.push({ intervalo: em(c.efeito.valor), valor: ficha.efeito });
    for (const atributo of ATRIBUTOS) {
      valores.push({
        intervalo: em({
          coluna: ATRIBUTOS_TABELA.colunas.base,
          linha: ATRIBUTOS_TABELA.linhas[atributo],
        }),
        valor: ficha.atributos[atributo],
      });
    }
    try {
      await this.api.escreverCelulas(valores);
    } catch (erro) {
      await this.api.apagarAba(criada).catch(() => undefined);
      this.cacheAbas.invalidar();
      throw erro;
    }
    return aba;
  }

  async buscarFicha(nomeAba: string): Promise<Ficha> {
    const aba = await this.exigirAba(nomeAba);
    try {
      return await this.lerAba(aba);
    } catch (erro) {
      if (!(erro instanceof ErroPlanilha) || erro.tipo !== 'invalido') throw erro;
      if (this.cacheAbas.idade('abas') >= ABAS_RECENTES_MS) this.cacheAbas.invalidar();
      const atual = await this.exigirAba(nomeAba);
      if (atual === aba) throw erro;
      return this.lerAba(atual);
    }
  }

  async lerFichas(nomes: readonly string[]): Promise<Map<string, Ficha | Error>> {
    const lidas = new Map<string, Ficha | Error>();
    const abas: { nome: string; aba: string }[] = [];
    for (const nome of nomes) {
      const aba = await this.encontrarAba(nome);
      if (aba) abas.push({ nome, aba });
      else lidas.set(nome, new ErroPlanilha('nao-encontrada', `Não encontrei a ficha "${nome}".`));
    }
    if (!abas.length) return lidas;
    try {
      const grades = await this.api.lerIntervalos(abas.map((a) => intervalo(a.aba, INTERVALO_ABA)));
      for (const [n, { nome, aba }] of abas.entries())
        lidas.set(nome, lerFicha(aba, grades[n] ?? []));
      return lidas;
    } catch (erro) {
      if (!(erro instanceof ErroPlanilha) || erro.tipo !== 'invalido') throw erro;
      this.cacheAbas.invalidar();
    }
    for (const { nome } of abas) {
      const ficha = await this.buscarFicha(nome).catch((e: unknown) => e as Error);
      lidas.set(nome, ficha);
    }
    return lidas;
  }

  private lerAba(aba: string): Promise<Ficha> {
    return this.cacheFichas.obter(aba, async () => {
      const [grade] = await this.api.lerIntervalos([intervalo(aba, INTERVALO_ABA)]);
      return lerFicha(aba, grade ?? []);
    });
  }

  async buscarGuilda(nomeAba?: string): Promise<Guilda> {
    const aba = await this.procurar((abas) =>
      abas.find(
        (a) => ehAbaGuilda(a) && (nomeAba === undefined || chaveGuilda(a) === chaveGuilda(nomeAba)),
      ),
    );
    if (!aba) {
      const guildas = await this.listarGuildas();
      throw new ErroPlanilha(
        'nao-encontrada',
        nomeAba === undefined || guildas.length === 0
          ? 'A planilha não tem nenhuma aba de guilda.'
          : `Não encontrei a guilda "${nomeAba}" na planilha.`,
      );
    }
    return this.cacheGuildas.obter(aba, async () => {
      const [grade] = await this.api.lerIntervalos([intervalo(aba, INTERVALO_GUILDA)]);
      return lerGuilda(aba, grade ?? []);
    });
  }

  /**
   * Confere a aba modelo e todas as abas de personagem contra o mapa do layout,
   * numa única leitura. Abas sem avisos não aparecem no resultado.
   */
  async validarAbas(): Promise<ValidacaoAba[]> {
    this.cacheAbas.invalidar();
    const abas = [ABA_MODELO, ...(await this.listarPersonagens())];
    const grades = await this.api.lerIntervalos(abas.map((a) => intervalo(a, INTERVALO_ABA)));
    return abas
      .map((aba, i) => {
        const avisos = lerFicha(aba, grades[i] ?? []).avisos;
        // A aba modelo fica sem nome de propósito.
        return {
          aba,
          avisos: aba === ABA_MODELO ? avisos.filter((a) => !a.startsWith('nome')) : avisos,
        };
      })
      .filter((v) => v.avisos.length > 0);
  }

  /** Altera um campo da ficha, se o papel permitir. Devolve o valor gravado. */
  async editarCampo(
    nomeAba: string,
    campo: CampoPrincipal,
    entrada: string,
    papel: Papel,
  ): Promise<string | number> {
    const pos = CAMPOS_PRINCIPAL[campo];
    if (!podeEditar(pos.permissao, papel)) {
      throw new ErroEdicao(
        pos.permissao === 'ninguem'
          ? 'Esse campo não pode ser alterado pelo bot.'
          : 'Só o mestre pode alterar esse campo.',
      );
    }
    const valor = prepararValor(pos, entrada);
    const aba = await this.exigirAbaAtual(nomeAba);
    await this.emFila(aba, () =>
      this.api.escreverCelulas([
        { intervalo: intervalo(aba, enderecoA1(pos.valor.coluna, pos.valor.linha)), valor },
      ]),
    );
    return valor;
  }

  /** Altera múltiplo, base, valor+ ou valor− de um atributo. Só o mestre. */
  async editarAtributo(
    nomeAba: string,
    atributo: Atributo,
    coluna: ColunaAtributoEditavel,
    valor: number,
    papel: Papel,
  ): Promise<void> {
    if (papel !== 'mestre') throw new ErroEdicao('Só o mestre pode alterar atributos.');
    if (!Number.isInteger(valor) || valor < -999 || valor > 999) {
      throw new ErroEdicao(
        'O valor do atributo precisa ser um número inteiro de até 999, positivo ou negativo.',
      );
    }
    const aba = await this.exigirAbaAtual(nomeAba);
    const celula = enderecoA1(ATRIBUTOS_TABELA.colunas[coluna], ATRIBUTOS_TABELA.linhas[atributo]);
    await this.emFila(aba, () =>
      this.api.escreverCelulas([{ intervalo: intervalo(aba, celula), valor }]),
    );
  }

  private async emFila<T>(aba: string, tarefa: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(aba) ?? Promise.resolve();
    const atual = anterior.then(tarefa, tarefa);
    const fim = atual.catch(() => undefined);
    this.filas.set(aba, fim);
    try {
      return await atual;
    } finally {
      this.cacheFichas.invalidar(aba);
      if (this.filas.get(aba) === fim) this.filas.delete(aba);
    }
  }

  private async foiGravado(aba: string, escritas: readonly Escrita[]): Promise<boolean> {
    try {
      const celulas = await this.api.lerIntervalos(escritas.map((e) => intervalo(aba, e.celula)));
      return escritas.every((e, n) => texto(celulas[n] ?? [], 'A', 0) === String(e.valor).trim());
    } catch {
      return false;
    }
  }

  async alterar<R>(nomeAba: string, planejar: (grade: Grade) => Edicao<R>): Promise<R> {
    const aba = await this.exigirAbaAtual(nomeAba);
    return this.emFila(aba, async () => {
      const [grade] = await this.api.lerIntervalos([intervalo(aba, INTERVALO_ABA)]);
      const { escritas, resultado } = planejar(grade ?? []);
      if (!escritas.length) return resultado;
      try {
        await this.api.escreverCelulas(
          escritas.map((e) => ({ intervalo: intervalo(aba, e.celula), valor: e.valor })),
        );
      } catch (erro) {
        if (!(await this.foiGravado(aba, escritas))) throw erro;
      }
      return resultado;
    });
  }

  private exigirAbaAtual(nomeAba: string): Promise<string> {
    if (this.cacheAbas.idade('abas') > TTL_ABAS_MS) this.cacheAbas.invalidar();
    return this.exigirAba(nomeAba);
  }

  private async exigirAba(nomeAba: string): Promise<string> {
    const aba = await this.encontrarAba(nomeAba);
    if (!aba)
      throw new ErroPlanilha('nao-encontrada', `Não encontrei a ficha "${nomeAba}" na planilha.`);
    return aba;
  }
}

function chaveGuilda(nome: string): string {
  const chave = chaveBusca(nome);
  return chave.replace(/^guilda\s*/, '') || chave;
}

export function ehAbaGuilda(aba: string): boolean {
  return chaveBusca(aba).startsWith(chaveBusca(PREFIXO_ABA_GUILDA));
}

export function ehAbaPersonagem(aba: string): boolean {
  return chaveBusca(aba) !== chaveBusca(ABA_MODELO) && !ehAbaGuilda(aba);
}
