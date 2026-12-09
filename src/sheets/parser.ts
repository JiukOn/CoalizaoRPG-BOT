import { ATRIBUTOS, bonusDe, valorFinal, type Atributo } from '../core/atributos.ts';
import type {
  Equipamento,
  Ficha,
  ItemInventario,
  Personagem,
  ValorAtributo,
  Xp,
} from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { celula, enderecoA1, texto, type Grade } from './grade.ts';
import {
  ALTURA_BLOCO,
  ATRIBUTOS_TABELA,
  BLOCOS_EXTRAS,
  CAMPOS_EXTRA,
  CAMPOS_PRINCIPAL,
  COLUNAS_EQUIPAMENTO,
  EQUIPAMENTO_EXTRA,
  EQUIPAMENTO_PRINCIPAL,
  HABILIDADES,
  INVENTARIO,
  MARCADORES_HABILIDADE,
  MARCADORES_INVENTARIO,
  MARCADORES_VAZIO,
  SLOTS_EQUIPAMENTO,
  type PosicaoCampo,
  type SlotEquipamento,
} from './layout.ts';

const VAZIO = new Set(MARCADORES_VAZIO);
const VAZIO_HABILIDADE = new Set([...MARCADORES_VAZIO, ...MARCADORES_HABILIDADE]);
const VAZIO_INVENTARIO = new Set([...MARCADORES_VAZIO, ...MARCADORES_INVENTARIO]);

/** Normaliza um rótulo para comparação: sem acento, sem caixa e sem ":" no fim. */
export function chaveRotulo(rotulo: string): string {
  return chaveBusca(rotulo).replace(/:$/, '');
}

/** Leitor de um bloco da aba, com as linhas deslocadas a partir de `topo`. */
class LeitorBloco {
  readonly avisos: string[] = [];
  private readonly grade: Grade;
  private readonly topo: number;

  constructor(grade: Grade, topo: number) {
    this.grade = grade;
    this.topo = topo;
  }

  bruto(coluna: string, linha: number): string {
    return texto(this.grade, coluna, this.topo + linha);
  }

  numeroBruto(coluna: string, linha: number): number | null {
    const v = celula(this.grade, coluna, this.topo + linha);
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v.trim().replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  textoOuNulo(coluna: string, linha: number, vazios: Set<string> = VAZIO): string | null {
    const v = this.bruto(coluna, linha);
    return vazios.has(chaveBusca(v)) ? null : v;
  }

  endereco(coluna: string, linha: number): string {
    return enderecoA1(coluna, this.topo + linha);
  }

  conferirRotulo(coluna: string, linha: number, esperado: string): void {
    const atual = this.bruto(coluna, linha);
    if (chaveRotulo(atual) !== chaveRotulo(esperado)) {
      this.avisos.push(
        `rótulo em ${this.endereco(coluna, linha)} é "${atual}", esperado "${esperado}"`,
      );
    }
  }

  campoTexto(pos: PosicaoCampo): string | null {
    this.conferirRotulo(pos.rotulo.coluna, pos.rotulo.linha, pos.rotulo.texto);
    return this.textoOuNulo(pos.valor.coluna, pos.valor.linha);
  }

  campoInteiro(pos: PosicaoCampo): number | null {
    const t = this.campoTexto(pos);
    if (t === null) return null;
    const n = this.numeroBruto(pos.valor.coluna, pos.valor.linha);
    if (n === null || !Number.isInteger(n)) {
      this.avisos.push(
        `${this.endereco(pos.valor.coluna, pos.valor.linha)}: "${t}" não é um número inteiro`,
      );
      return null;
    }
    return n;
  }

  campoXp(pos: PosicaoCampo): Xp | null {
    const t = this.campoTexto(pos);
    if (t === null) return null;
    const m = /^(\d+)\s*(?:\/\s*(\d+))?$/.exec(t);
    if (!m?.[1]) {
      this.avisos.push(
        `${this.endereco(pos.valor.coluna, pos.valor.linha)}: XP "${t}" fora do formato "atual/próximo"`,
      );
      return null;
    }
    return { atual: Number(m[1]), proximo: m[2] ? Number(m[2]) : null };
  }
}

function lerAtributos(l: LeitorBloco): Record<Atributo, ValorAtributo> {
  const { linhaCabecalho, rotuloCabecalho, linhas, colunas } = ATRIBUTOS_TABELA;
  l.conferirRotulo(colunas.rotulo, linhaCabecalho, rotuloCabecalho);
  const resultado = {} as Record<Atributo, ValorAtributo>;
  for (const atributo of ATRIBUTOS) {
    const linha = linhas[atributo];
    l.conferirRotulo(colunas.rotulo, linha, atributo);
    const num = (col: string, padrao: number) => l.numeroBruto(col, linha) ?? padrao;
    const base = {
      multiplo: num(colunas.multiplo, 1),
      base: num(colunas.base, 0),
      mais: num(colunas.mais, 0),
      menos: num(colunas.menos, 0),
    };
    // Final e bônus vêm das fórmulas da planilha; se estiverem vazios, recalcula com a mesma regra.
    const final = l.numeroBruto(colunas.final, linha) ?? valorFinal(base);
    const bonus = Math.trunc(l.numeroBruto(colunas.bonus, linha) ?? bonusDe(final));
    resultado[atributo] = { ...base, final, bonus };
  }
  return resultado;
}

function lerHabilidades(l: LeitorBloco): { legado: string | null; habilidades: string[] } {
  l.conferirRotulo(HABILIDADES.coluna, HABILIDADES.linhaRotulo, HABILIDADES.rotulo);
  const legado = l.textoOuNulo(HABILIDADES.coluna, HABILIDADES.primeiraLinha, VAZIO_HABILIDADE);
  const habilidades: string[] = [];
  for (let linha = HABILIDADES.primeiraLinha + 1; linha <= HABILIDADES.ultimaLinha; linha++) {
    const h = l.textoOuNulo(HABILIDADES.coluna, linha, VAZIO_HABILIDADE);
    if (h !== null) habilidades.push(h);
  }
  return { legado, habilidades };
}

/**
 * Lê os slots conhecidos e também slots criados à mão na coluna J (ex.: "Bico"),
 * que entram com o próprio rótulo como chave.
 */
function lerEquipamento(
  l: LeitorBloco,
  mapa: Record<SlotEquipamento, { linha: number; rotulo: string }>,
): Partial<Record<string, Equipamento>> {
  const resultado: Partial<Record<string, Equipamento>> = {};
  const ler = (linha: number): Equipamento | null => {
    const nome = l.textoOuNulo(COLUNAS_EQUIPAMENTO.nome, linha);
    if (nome === null) return null;
    return {
      nome,
      atributo: l.textoOuNulo(COLUNAS_EQUIPAMENTO.atributo, linha),
      caracteristica: l.textoOuNulo(COLUNAS_EQUIPAMENTO.caracteristica, linha),
    };
  };

  const linhasConhecidas = new Set<number>();
  for (const slot of SLOTS_EQUIPAMENTO) {
    const { linha, rotulo } = mapa[slot];
    linhasConhecidas.add(linha);
    l.conferirRotulo(COLUNAS_EQUIPAMENTO.rotulo, linha, rotulo);
    const item = ler(linha);
    if (item) resultado[slot] = item;
  }

  const primeira = Math.min(...linhasConhecidas);
  const ultima = Math.max(...linhasConhecidas);
  for (let linha = primeira; linha <= ultima; linha++) {
    if (linhasConhecidas.has(linha)) continue;
    const rotulo = l.bruto(COLUNAS_EQUIPAMENTO.rotulo, linha);
    if (rotulo === '') continue;
    const item = ler(linha);
    if (item) resultado[rotulo] = item;
  }
  return resultado;
}

/** "Peixes (12)" → { nome: "Peixes", quantidade: 12 }. */
export function lerItemInventario(textoItem: string): ItemInventario {
  const m = /^(.*\S)\s*\((\d+)\)$/.exec(textoItem);
  if (m?.[1] && m[2]) return { texto: textoItem, nome: m[1], quantidade: Number(m[2]) };
  return { texto: textoItem, nome: textoItem, quantidade: 1 };
}

function lerInventario(l: LeitorBloco): ItemInventario[] {
  l.conferirRotulo('A', INVENTARIO.linhaRotulo, INVENTARIO.rotulo);
  const itens: ItemInventario[] = [];
  for (const linha of INVENTARIO.linhas) {
    for (const coluna of INVENTARIO.colunas) {
      const t = l.textoOuNulo(coluna, linha, VAZIO_INVENTARIO);
      if (t !== null) itens.push(lerItemInventario(t));
    }
  }
  return itens;
}

function juntarHistoria(a: string | null, b: string | null): string | null {
  const partes = [a, b].filter((p): p is string => p !== null);
  return partes.length ? partes.join(' ') : null;
}

function lerPersonagem(
  l: LeitorBloco,
  campos: typeof CAMPOS_EXTRA,
  equipamento: Record<SlotEquipamento, { linha: number; rotulo: string }>,
): Personagem {
  return {
    nome: l.campoTexto(campos.nome),
    idade: l.campoInteiro(campos.idade),
    nivel: l.campoInteiro(campos.nivel),
    xp: l.campoXp(campos.xp),
    dinheiro: l.campoInteiro(campos.dinheiro),
    especie: l.campoTexto(campos.especie),
    personalidade: l.campoTexto(campos.personalidade),
    fraseDeEfeito: l.campoTexto(campos.fraseDeEfeito),
    aura: l.campoTexto(campos.aura),
    guilda: l.campoTexto(campos.guilda),
    historia: juntarHistoria(l.campoTexto(campos.historia1), l.campoTexto(campos.historia2)),
    tendencias: l.campoTexto(campos.tendencias),
    observacao: l.campoTexto(campos.observacao),
    classe: l.campoTexto(campos.classe),
    atributos: lerAtributos(l),
    ...lerHabilidades(l),
    equipamento: lerEquipamento(l, equipamento),
    inventario: lerInventario(l),
  };
}

/** Um bloco extra existe se tem o rótulo "Nome" no topo; só entra na ficha se o nome estiver preenchido. */
function lerExtras(grade: Grade, avisos: string[]): Personagem[] {
  const extras: Personagem[] = [];
  for (let i = 1; i <= BLOCOS_EXTRAS; i++) {
    const topo = i * ALTURA_BLOCO;
    const l = new LeitorBloco(grade, topo);
    if (chaveRotulo(l.bruto('A', 0)) !== 'nome') continue;
    if (l.textoOuNulo('B', 0) === null) continue;
    extras.push(lerPersonagem(l, CAMPOS_EXTRA, EQUIPAMENTO_EXTRA));
    avisos.push(...l.avisos.map((a) => `bloco ${i + 1}: ${a}`));
  }
  return extras;
}

/** Converte as células de uma aba de personagem em uma ficha. Função pura: não acessa a rede. */
export function lerFicha(aba: string, grade: Grade): Ficha {
  const l = new LeitorBloco(grade, 0);
  const principal = lerPersonagem(l, CAMPOS_PRINCIPAL, EQUIPAMENTO_PRINCIPAL);
  const ficha: Ficha = {
    aba,
    ...principal,
    apelido: l.campoTexto(CAMPOS_PRINCIPAL.apelido),
    altura: l.campoTexto(CAMPOS_PRINCIPAL.altura),
    aniversario: l.campoTexto(CAMPOS_PRINCIPAL.aniversario),
    efeito: l.campoTexto(CAMPOS_PRINCIPAL.efeito),
    extras: [],
    avisos: l.avisos,
  };
  if (ficha.nome === null) ficha.avisos.push('nome do personagem (B1) está vazio');
  ficha.extras = lerExtras(grade, ficha.avisos);
  return ficha;
}
