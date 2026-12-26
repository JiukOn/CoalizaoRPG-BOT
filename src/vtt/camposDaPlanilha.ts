import {
  campoDaHabilidade,
  campoDoItem,
  ehDeLista,
  escreverItem,
  lerItem,
  type Campos,
  type Mudanca,
  type Valor,
} from '@coalizao/compartilhado/ficha.ts';
import { ATRIBUTOS, ehAtributo } from '../core/atributos.ts';
import { dividirHistoria } from '../core/criacao.ts';
import type { Ficha } from '../core/ficha.ts';
import {
  DIVISOR,
  ErroEdicao,
  espacos,
  lerCampo,
  lerSlot,
  linhasDeHabilidade,
  type Escrita,
} from '../sheets/edicoes.ts';
import { celula, enderecoA1, type Grade } from '../sheets/grade.ts';
import {
  ATRIBUTOS_TABELA,
  CAMPOS_PRINCIPAL,
  SLOTS_EQUIPAMENTO,
  type CampoPrincipal,
  type SlotEquipamento,
} from '../sheets/layout.ts';

const TEXTOS = [
  'especie',
  'personalidade',
  'aura',
  'classe',
  'fraseDeEfeito',
  'tendencias',
  'apelido',
  'altura',
  'aniversario',
  'guilda',
  'efeito',
  'observacao',
] as const;

const nomeSimples = (nome: string): string => nome.split(DIVISOR)[0]?.trim() ?? nome;

export function formatoQuebrado(ficha: Ficha): string | null {
  const aviso = ficha.avisos.find((a) => a.startsWith('rótulo em'));
  return aviso ? `A aba "${ficha.aba}" mudou de formato: ${aviso}.` : null;
}

export function camposDaFicha(ficha: Ficha): Campos {
  const campos: Campos = {};
  const numero = (campo: 'idade' | 'nivel' | 'xp' | 'dinheiro', valor: number | null) => {
    const { coluna, linha } = CAMPOS_PRINCIPAL[campo].valor;
    const ilegivel = ficha.avisos.some((a) => a.startsWith(`${enderecoA1(coluna, linha)}:`));
    if (valor !== null) campos[campo] = valor;
    else if (!ilegivel && (campo === 'xp' || campo === 'dinheiro')) campos[campo] = 0;
  };
  numero('idade', ficha.idade);
  numero('nivel', ficha.nivel);
  numero('xp', ficha.xp?.atual ?? null);
  numero('dinheiro', ficha.dinheiro);
  for (const campo of TEXTOS) campos[campo] = ficha[campo] ?? '';
  campos.historia = ficha.historia ?? '';
  for (const a of ATRIBUTOS) {
    const { multiplo, base, mais, menos } = ficha.atributos[a];
    campos[`atributo.${a}.multiplo`] = multiplo;
    campos[`atributo.${a}.base`] = base;
    campos[`atributo.${a}.ajuste`] = a === 'VIT' ? mais : mais - menos;
  }
  campos.legado = ficha.legado ?? '';
  for (const h of ficha.habilidades) campos[campoDaHabilidade(h)] = h;
  for (const slot of SLOTS_EQUIPAMENTO) campos[`corpo.${slot}`] = ficha.equipamento[slot]?.nome ?? '';
  for (const { nome, quantidade } of ficha.inventario) {
    const simples = nomeSimples(nome);
    const campo = campoDoItem(simples);
    const antes = campos[campo];
    const total = quantidade + (typeof antes === 'string' ? lerItem(antes).quantidade : 0);
    campos[campo] = escreverItem(simples, total);
  }
  return campos;
}

export interface Plano {
  escritas: Escrita[];
  feitas: Mudanca[];
  recusadas: { campo: string; valor: Valor; motivo: string }[];
}

export function planejarEscritas(grade: Grade, mudancas: readonly Mudanca[]): Plano {
  const escritas = new Map<string, string | number>();
  const feitas: Mudanca[] = [];
  const recusadas: Plano['recusadas'] = [];
  const gravar = (endereco: string, valor: string | number) => escritas.set(endereco, valor);
  const { ocupados, livres } = espacos(grade);
  const habilidades = linhasDeHabilidade(grade);

  const campoSimples = (campo: CampoPrincipal, valor: string | number) => {
    gravar(lerCampo(grade, campo).celula, valor);
  };

  const gravarXp = (atual: number, nivel: number | null) => {
    const xp = lerCampo(grade, 'xp');
    const proximo = nivel ? 20 * nivel : Number(xp.texto.split('/')[1]) || 0;
    gravar(xp.celula, proximo ? `${atual}/${proximo}` : atual);
  };

  const gravarItem = (campo: string, valor: string | null) => {
    const iguais = ocupados.filter((o) => campoDoItem(nomeSimples(o.nome)) === campo);
    const alvo = valor === null ? 0 : lerItem(valor).quantidade;
    let falta = alvo - iguais.reduce((soma, o) => soma + o.quantidade, 0);
    const mexer = (o: (typeof ocupados)[number], quantidade: number) => {
      o.quantidade = quantidade;
      gravar(o.celula, quantidade ? escreverItem(o.nome, quantidade) : '');
      if (quantidade) return;
      ocupados.splice(ocupados.indexOf(o), 1);
      livres.push(o.celula);
    };
    if (falta > 0) {
      const simples = iguais.find((o) => !o.nome.includes(DIVISOR));
      if (simples) {
        mexer(simples, simples.quantidade + falta);
        return;
      }
      const livre = livres.shift();
      if (!livre) throw new ErroEdicao('O inventário da planilha está cheio.');
      gravar(livre, escreverItem(lerItem(valor ?? '').nome, falta));
      return;
    }
    for (const o of iguais.toSorted((a, b) => a.nome.length - b.nome.length)) {
      if (!falta) break;
      const tirar = Math.min(o.quantidade, -falta);
      falta += tirar;
      mexer(o, o.quantidade - tirar);
    }
  };

  const gravarHabilidade = (campo: string, valor: string | null) => {
    const atual = habilidades.find((h) => !h.legado && h.texto && campoDaHabilidade(h.texto) === campo);
    if (valor === null) {
      if (!atual) return;
      atual.texto = '';
      gravar(atual.celula, '');
      return;
    }
    const livre = atual ?? habilidades.find((h) => !h.legado && !h.texto);
    if (!livre) throw new ErroEdicao('A lista de habilidades da planilha está cheia.');
    livre.texto = valor;
    gravar(livre.celula, valor);
  };

  const gravarCorpo = (slot: SlotEquipamento, valor: string) => {
    const lugar = lerSlot(grade, slot);
    gravar(lugar.nome.celula, valor);
    if (lugar.atributo.texto) gravar(lugar.atributo.celula, '');
    if (lugar.caracteristica.texto) gravar(lugar.caracteristica.celula, '');
  };

  const gravarAtributo = (atributo: string, coluna: string, valor: number) => {
    if (!ehAtributo(atributo)) throw new ErroEdicao('Não conheço esse atributo.');
    const linha = ATRIBUTOS_TABELA.linhas[atributo];
    const { colunas } = ATRIBUTOS_TABELA;
    if (coluna === 'multiplo' || coluna === 'base') {
      gravar(enderecoA1(colunas[coluna], linha), valor);
      return;
    }
    if (atributo === 'VIT') {
      gravar(enderecoA1(colunas.mais, linha), valor);
      return;
    }
    let mais = Number(celula(grade, colunas.mais, linha)) || 0;
    let menos = Number(celula(grade, colunas.menos, linha)) || 0;
    const diferenca = valor - (mais - menos);
    if (diferenca > 0) {
      const recuperado = Math.min(Math.max(menos, 0), diferenca);
      menos -= recuperado;
      mais += diferenca - recuperado;
    } else {
      const perdido = Math.min(Math.max(mais, 0), -diferenca);
      mais -= perdido;
      menos += -diferenca - perdido;
    }
    gravar(enderecoA1(colunas.mais, linha), mais);
    gravar(enderecoA1(colunas.menos, linha), menos);
  };

  const gravarMudanca = ({ campo, para }: Mudanca) => {
    const [grupo = '', parte = '', coluna = ''] = campo.split('.');
    if (grupo === 'item') gravarItem(campo, para === null ? null : String(para));
    else if (grupo === 'habilidade') gravarHabilidade(campo, para === null ? null : String(para));
    else if (grupo === 'atributo') gravarAtributo(parte, coluna, Number(para));
    else if (grupo === 'corpo') {
      const slot = SLOTS_EQUIPAMENTO.find((s) => s === parte);
      if (!slot) throw new ErroEdicao('Não conheço essa parte do corpo.');
      gravarCorpo(slot, String(para ?? ''));
    } else if (campo === 'legado') {
      const legado = habilidades.find((h) => h.legado);
      if (legado) gravar(legado.celula, String(para ?? ''));
    } else if (campo === 'xp') {
      const nivel = mudancas.find((m) => m.campo === 'nivel');
      gravarXp(Number(para), nivel ? Number(nivel.para) : null);
    } else if (campo === 'nivel') {
      campoSimples('nivel', Number(para));
      const xp = /^(\d+)\s*\//.exec(lerCampo(grade, 'xp').texto);
      if (xp && !mudancas.some((m) => m.campo === 'xp')) gravarXp(Number(xp[1]), Number(para));
    } else if (campo === 'historia') {
      const [a, b] = dividirHistoria(String(para ?? ''));
      campoSimples('historia1', a);
      campoSimples('historia2', b);
    } else if (campo === 'idade' || campo === 'dinheiro') campoSimples(campo, Number(para));
    else {
      const simples = TEXTOS.find((t) => t === campo);
      if (!simples) throw new ErroEdicao('A planilha não tem esse campo.');
      campoSimples(simples, String(para ?? ''));
    }
  };

  const saidasAntes = mudancas.toSorted((a, b) => Number(b.para === null) - Number(a.para === null));
  for (const mudanca of saidasAntes) {
    try {
      gravarMudanca(mudanca);
      feitas.push(mudanca);
    } catch (erro) {
      if (!(erro instanceof ErroEdicao)) throw erro;
      recusadas.push({ campo: mudanca.campo, valor: mudanca.para, motivo: erro.message });
    }
  }
  return {
    escritas: [...escritas].map(([endereco, valor]) => ({ celula: endereco, valor })),
    feitas,
    recusadas,
  };
}

export function limparCampos(campos: Campos): Campos {
  const limpos: Campos = {};
  for (const [campo, valor] of Object.entries(campos)) {
    if (typeof valor === 'number') limpos[campo] = valor;
    if (typeof valor !== 'string') continue;
    // eslint-disable-next-line no-control-regex
    const limpo = valor.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
    if (limpo || !ehDeLista(campo)) limpos[campo] = limpo;
  }
  return limpos;
}
