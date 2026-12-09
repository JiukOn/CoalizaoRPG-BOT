import { chaveBusca } from '../core/text.ts';
import type { ItemInventario } from '../core/ficha.ts';
import { letraColuna, texto, type Grade } from './grade.ts';
import { MARCADORES_VAZIO } from './layout.ts';
import { chaveRotulo, lerItemInventario } from './parser.ts';

export interface MembroGuilda {
  nome: string;
  cargo: string | null;
}

export interface Guilda {
  aba: string;
  /** Nome da guilda: o título da aba sem o prefixo "Guilda". */
  nome: string;
  membros: MembroGuilda[];
  inventario: ItemInventario[];
  avisos: string[];
}

const VAZIO = new Set(MARCADORES_VAZIO);

/**
 * Lê uma aba de guilda. O layout atual tem o cabeçalho "Membros | Cargo | … | Inventário da Guilda"
 * em uma linha e, abaixo, um membro por linha e os itens espalhados a partir da coluna do inventário.
 * Os cabeçalhos são procurados pelo texto, então a tabela pode mudar de lugar.
 */
export function lerGuilda(aba: string, grade: Grade): Guilda {
  const guilda: Guilda = {
    aba,
    nome: aba.replace(/^guilda\s*/i, '').trim() || aba,
    membros: [],
    inventario: [],
    avisos: [],
  };

  let linhaCabecalho = -1;
  let colMembros = '';
  let colCargo = '';
  let colInventario = -1;
  for (let linha = 0; linha < grade.length && linhaCabecalho < 0; linha++) {
    const celulas = grade[linha] ?? [];
    celulas.forEach((valor, i) => {
      const chave = chaveRotulo(String(valor ?? ''));
      const coluna = letraColuna(i);
      if (chave === 'membros') {
        linhaCabecalho = linha;
        colMembros = coluna;
      } else if (chave === 'cargo') colCargo = coluna;
      else if (chave.startsWith('inventario')) colInventario = i;
    });
  }

  if (linhaCabecalho < 0) {
    guilda.avisos.push('cabeçalho "Membros" não encontrado');
    return guilda;
  }

  for (let linha = linhaCabecalho + 1; linha < grade.length; linha++) {
    const nome = texto(grade, colMembros, linha);
    if (nome !== '' && !VAZIO.has(chaveBusca(nome))) {
      const cargo = colCargo ? texto(grade, colCargo, linha) : '';
      guilda.membros.push({ nome, cargo: cargo === '' ? null : cargo });
    }
    if (colInventario >= 0) {
      const celulas = grade[linha] ?? [];
      for (let i = colInventario; i < celulas.length; i++) {
        const t = String(celulas[i] ?? '').trim();
        if (t !== '' && !VAZIO.has(chaveBusca(t))) guilda.inventario.push(lerItemInventario(t));
      }
    }
  }

  if (colInventario < 0) guilda.avisos.push('coluna "Inventário da Guilda" não encontrada');
  return guilda;
}
