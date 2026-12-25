import type { Xp } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { celula, enderecoA1, texto, type Grade } from './grade.ts';
import {
  CAMPOS_PRINCIPAL,
  CAPACIDADE_INVENTARIO,
  COLUNAS_EQUIPAMENTO,
  EQUIPAMENTO_PRINCIPAL,
  HABILIDADES,
  INVENTARIO,
  MARCADORES_HABILIDADE,
  MARCADORES_INVENTARIO,
  MARCADORES_VAZIO,
  NOME_SLOT,
  type CampoPrincipal,
  type SlotEquipamento,
} from './layout.ts';
import { chaveRotulo, lerItemInventario } from './parser.ts';

export class ErroEdicao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroEdicao';
  }
}

export interface Escrita {
  celula: string;
  valor: string | number;
}

export interface Edicao<R> {
  escritas: Escrita[];
  resultado: R;
}

const DIVISOR = ' · ';
const VAZIO = new Set(MARCADORES_VAZIO);
const VAZIO_INVENTARIO = new Set([...MARCADORES_VAZIO, ...MARCADORES_INVENTARIO]);
const VAZIO_HABILIDADE = new Set([...MARCADORES_VAZIO, ...MARCADORES_HABILIDADE]);
const QUANTIDADE_MAXIMA = 1_000_000;
const VALOR_MAXIMO = 1_000_000_000;

function conferir(grade: Grade, coluna: string, linha: number, esperado: string): void {
  if (chaveRotulo(texto(grade, coluna, linha)) === chaveRotulo(esperado)) return;
  throw new ErroEdicao(
    `A aba mudou de formato: eu esperava "${esperado}" em ${enderecoA1(coluna, linha)}. Nada foi alterado. Avise o mestre.`,
  );
}

interface Espaco {
  celula: string;
  texto: string;
  nome: string;
  quantidade: number;
}

function espacos(grade: Grade): { ocupados: Espaco[]; livres: string[] } {
  conferir(grade, 'A', INVENTARIO.linhaRotulo, INVENTARIO.rotulo);
  const ocupados: Espaco[] = [];
  const livres: string[] = [];
  for (const linha of INVENTARIO.linhas) {
    for (const coluna of INVENTARIO.colunas) {
      const t = texto(grade, coluna, linha);
      const endereco = enderecoA1(coluna, linha);
      if (VAZIO_INVENTARIO.has(chaveBusca(t))) livres.push(endereco);
      else ocupados.push({ celula: endereco, ...lerItemInventario(t) });
    }
  }
  return { ocupados, livres };
}

function formatarItem(nome: string, quantidade: number): string {
  if (quantidade === 1 && lerItemInventario(nome).nome === nome) return nome;
  return `${nome} (${quantidade})`;
}

function procurarItem(ocupados: Espaco[], pedido: string): Espaco {
  const chave = chaveBusca(pedido);
  const exato = ocupados.find((o) => chaveBusca(o.nome) === chave || chaveBusca(o.texto) === chave);
  if (exato) return exato;
  const parecidos = ocupados.filter((o) => chaveBusca(o.nome).startsWith(chave));
  if (parecidos.length > 1) {
    throw new ErroEdicao(
      `Mais de um item começa com "${pedido}". Escolha um da lista de sugestões.`,
    );
  }
  if (!parecidos[0]) throw new ErroEdicao(`Não encontrei "${pedido}" no inventário.`);
  return parecidos[0];
}

export interface ItemAlterado {
  nome: string;
  quantidade: number;
  total: number;
}

export function adicionarItem(
  grade: Grade,
  pedido: string,
  quantidade: number,
): Edicao<ItemAlterado> {
  const lido = lerItemInventario(pedido);
  const somar = lido.quantidade * quantidade;
  if (VAZIO_INVENTARIO.has(chaveBusca(lido.nome))) {
    throw new ErroEdicao('Escreva o nome do item.');
  }
  const { ocupados, livres } = espacos(grade);
  const igual = ocupados.find((o) => chaveBusca(o.nome) === chaveBusca(lido.nome));
  const total = (igual?.quantidade ?? 0) + somar;
  if (somar < 1 || total > QUANTIDADE_MAXIMA) {
    throw new ErroEdicao('Essa quantidade está fora do permitido.');
  }
  const destino = igual?.celula ?? livres[0];
  if (!destino) {
    throw new ErroEdicao(
      `O inventário está cheio: os ${CAPACIDADE_INVENTARIO} espaços têm itens. Tire algum antes.`,
    );
  }
  const nome = igual?.nome ?? lido.nome;
  return {
    escritas: [{ celula: destino, valor: formatarItem(nome, total) }],
    resultado: { nome, quantidade: somar, total },
  };
}

export function removerItem(
  grade: Grade,
  pedido: string,
  quantidade: number,
): Edicao<ItemAlterado> {
  const item = procurarItem(espacos(grade).ocupados, pedido);
  if (quantidade > item.quantidade) {
    throw new ErroEdicao(
      `Só há ${item.quantidade} de "${item.nome}" no inventário, então não dá para tirar ${quantidade}.`,
    );
  }
  const total = item.quantidade - quantidade;
  return {
    escritas: [{ celula: item.celula, valor: total ? formatarItem(item.nome, total) : '' }],
    resultado: { nome: item.nome, quantidade, total },
  };
}

function lerSlot(grade: Grade, slot: SlotEquipamento) {
  const { linha, rotulo } = EQUIPAMENTO_PRINCIPAL[slot];
  conferir(grade, COLUNAS_EQUIPAMENTO.rotulo, linha, rotulo);
  const ler = (coluna: string) => {
    const t = texto(grade, coluna, linha);
    return { celula: enderecoA1(coluna, linha), texto: VAZIO.has(chaveBusca(t)) ? '' : t };
  };
  return {
    nome: ler(COLUNAS_EQUIPAMENTO.nome),
    atributo: ler(COLUNAS_EQUIPAMENTO.atributo),
    caracteristica: ler(COLUNAS_EQUIPAMENTO.caracteristica),
  };
}

export interface ItemEquipado {
  nome: string;
  slot: SlotEquipamento;
}

export function equiparItem(
  grade: Grade,
  pedido: string,
  slot: SlotEquipamento,
): Edicao<ItemEquipado> {
  const lugar = lerSlot(grade, slot);
  if (lugar.nome.texto || lugar.atributo.texto || lugar.caracteristica.texto) {
    throw new ErroEdicao(
      `O espaço ${NOME_SLOT[slot]} já está ocupado${lugar.nome.texto ? ` por "${lugar.nome.texto}"` : ''}. Use \`/inventario guardar\` antes.`,
    );
  }
  const item = procurarItem(espacos(grade).ocupados, pedido);
  const { escritas } = removerItem(grade, item.texto, 1);
  const [nome = item.nome, atributo = '', ...resto] = item.nome.split(DIVISOR);
  escritas.push({ celula: lugar.nome.celula, valor: nome });
  if (!VAZIO.has(atributo)) escritas.push({ celula: lugar.atributo.celula, valor: atributo });
  if (resto.length) {
    escritas.push({ celula: lugar.caracteristica.celula, valor: resto.join(DIVISOR) });
  }
  return { escritas, resultado: { nome, slot } };
}

export function guardarItem(grade: Grade, slot: SlotEquipamento): Edicao<ItemEquipado> {
  const lugar = lerSlot(grade, slot);
  const nome = lugar.nome.texto;
  if (!nome) throw new ErroEdicao(`Não há nada equipado em ${NOME_SLOT[slot]}.`);
  const partes = [nome];
  if (lugar.atributo.texto || lugar.caracteristica.texto) partes.push(lugar.atributo.texto || '-');
  if (lugar.caracteristica.texto) partes.push(lugar.caracteristica.texto);
  const completo = partes.join(DIVISOR);
  const { ocupados, livres } = espacos(grade);
  const igual = ocupados.find((o) => chaveBusca(o.nome) === chaveBusca(completo));
  const destino = igual?.celula ?? livres[0];
  if (!destino) {
    throw new ErroEdicao('O inventário está cheio. Tire algum item antes de guardar este.');
  }
  return {
    escritas: [
      {
        celula: destino,
        valor: formatarItem(igual?.nome ?? completo, (igual?.quantidade ?? 0) + 1),
      },
      { celula: lugar.nome.celula, valor: '' },
      { celula: lugar.atributo.celula, valor: '' },
      { celula: lugar.caracteristica.celula, valor: '' },
    ],
    resultado: { nome, slot },
  };
}

function linhasDeHabilidade(grade: Grade) {
  conferir(grade, HABILIDADES.coluna, HABILIDADES.linhaRotulo, HABILIDADES.rotulo);
  const linhas: { celula: string; texto: string; legado: boolean }[] = [];
  const { primeiraLinha, ultimaLinha }: { primeiraLinha: number; ultimaLinha: number } =
    HABILIDADES;
  for (let linha = primeiraLinha; linha <= ultimaLinha; linha++) {
    const t = texto(grade, HABILIDADES.coluna, linha);
    linhas.push({
      celula: enderecoA1(HABILIDADES.coluna, linha),
      texto: VAZIO_HABILIDADE.has(chaveBusca(t)) ? '' : t,
      legado: linha === primeiraLinha,
    });
  }
  return linhas;
}

export function adicionarHabilidade(grade: Grade, nome: string, legado: boolean): Edicao<string> {
  if (VAZIO_HABILIDADE.has(chaveBusca(nome))) {
    throw new ErroEdicao('Escreva o nome da habilidade.');
  }
  const linhas = linhasDeHabilidade(grade);
  if (linhas.some((l) => chaveBusca(l.texto) === chaveBusca(nome))) {
    throw new ErroEdicao(`O personagem já tem a habilidade "${nome}".`);
  }
  const livre = linhas.find((l) => l.legado === legado && l.texto === '');
  if (!livre) {
    throw new ErroEdicao(
      legado
        ? 'O personagem já tem uma habilidade Legado. Tire a atual antes.'
        : 'Não há espaço livre na lista de habilidades da ficha.',
    );
  }
  return { escritas: [{ celula: livre.celula, valor: nome }], resultado: nome };
}

export function removerHabilidade(grade: Grade, nome: string): Edicao<string> {
  const achada = linhasDeHabilidade(grade).find(
    (l) => l.texto !== '' && chaveBusca(l.texto) === chaveBusca(nome),
  );
  if (!achada) throw new ErroEdicao(`O personagem não tem a habilidade "${nome}".`);
  return { escritas: [{ celula: achada.celula, valor: '' }], resultado: achada.texto };
}

export interface Recompensa {
  xp: Xp | null;
  dinheiro: number | null;
  podeSubir: boolean;
}

function lerCampo(grade: Grade, campo: CampoPrincipal): { celula: string; texto: string } {
  const { rotulo, valor } = CAMPOS_PRINCIPAL[campo];
  conferir(grade, rotulo.coluna, rotulo.linha, rotulo.texto);
  const t = texto(grade, valor.coluna, valor.linha);
  return {
    celula: enderecoA1(valor.coluna, valor.linha),
    texto: VAZIO.has(chaveBusca(t)) ? '' : t,
  };
}

function naoLido(campo: string, valor: string): never {
  throw new ErroEdicao(
    `Não consegui ler ${campo} da ficha ("${valor}"). Nada foi alterado. Corrija com \`/ficha editar\` e tente de novo.`,
  );
}

function somar(atual: number, mais: number, campo: string): number {
  const total = atual + mais;
  if (total < 0) throw new ErroEdicao(`O personagem tem só ${atual} de ${campo}.`);
  if (total > VALOR_MAXIMO) throw new ErroEdicao(`O total de ${campo} passaria do permitido.`);
  return total;
}

export function recompensar(grade: Grade, xp: number, dinheiro: number): Edicao<Recompensa> {
  const escritas: Escrita[] = [];
  const resultado: Recompensa = { xp: null, dinheiro: null, podeSubir: false };
  if (dinheiro) {
    const campo = lerCampo(grade, 'dinheiro');
    if (!/^\d*$/.test(campo.texto)) naoLido('o dinheiro', campo.texto);
    resultado.dinheiro = somar(Number(campo.texto), dinheiro, 'dinheiro');
    escritas.push({ celula: campo.celula, valor: resultado.dinheiro });
  }
  if (xp) {
    const campo = lerCampo(grade, 'xp');
    const m = /^(\d{1,7})\s*(?:\/\s*(\d{1,7}))?$/.exec(campo.texto || '0');
    if (!m) naoLido('o XP', campo.texto);
    const { coluna, linha } = CAMPOS_PRINCIPAL.nivel.valor;
    const nivel = Number(celula(grade, coluna, linha));
    const proximo = m[2] ? Number(m[2]) : Number.isInteger(nivel) && nivel > 0 ? 20 * nivel : null;
    const atual = somar(Number(m[1]), xp, 'XP');
    resultado.xp = { atual, proximo };
    resultado.podeSubir = xp > 0 && proximo !== null && atual >= proximo;
    escritas.push({
      celula: campo.celula,
      valor: proximo === null ? atual : `${atual}/${proximo}`,
    });
  }
  return { escritas, resultado };
}
