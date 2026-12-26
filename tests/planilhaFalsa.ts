import type { ApiPlanilha } from '../src/sheets/cliente.ts';
import { enderecoA1, indiceColuna, type Celula } from '../src/sheets/grade.ts';
import {
  ATRIBUTOS_TABELA,
  CAMPOS_PRINCIPAL,
  EQUIPAMENTO_PRINCIPAL,
  HABILIDADES,
  INVENTARIO,
} from '../src/sheets/layout.ts';

export class PlanilhaFalsa implements ApiPlanilha {
  readonly abas = new Map<string, Map<string, Celula>>();
  gravacoes = 0;
  leituras = 0;

  criar(aba: string, celulas: Record<string, Celula> = {}): this {
    const rotulos: Record<string, Celula> = {
      [enderecoA1('A', INVENTARIO.linhaRotulo)]: INVENTARIO.rotulo,
      [enderecoA1(HABILIDADES.coluna, HABILIDADES.linhaRotulo)]: HABILIDADES.rotulo,
      [enderecoA1('A', ATRIBUTOS_TABELA.linhaCabecalho)]: ATRIBUTOS_TABELA.rotuloCabecalho,
      B1: aba,
    };
    for (const { rotulo } of Object.values(CAMPOS_PRINCIPAL)) {
      rotulos[enderecoA1(rotulo.coluna, rotulo.linha)] = rotulo.texto;
    }
    for (const { linha, rotulo } of Object.values(EQUIPAMENTO_PRINCIPAL)) {
      rotulos[enderecoA1('J', linha)] = rotulo;
    }
    for (const [atributo, linha] of Object.entries(ATRIBUTOS_TABELA.linhas)) {
      rotulos[enderecoA1('A', linha)] = atributo;
    }
    this.abas.set(aba, new Map(Object.entries({ ...rotulos, ...celulas })));
    return this;
  }

  ver(aba: string, celula: string): Celula {
    return this.abas.get(aba)?.get(celula) ?? null;
  }

  por(aba: string, celula: string, valor: Celula): void {
    this.abas.get(aba)?.set(celula, valor);
  }

  listarAbas(): Promise<string[]> {
    return Promise.resolve([...this.abas.keys()]);
  }

  lerIntervalos(intervalos: readonly string[]): Promise<Celula[][][]> {
    this.leituras++;
    return Promise.resolve(
      intervalos.map((i) => {
        const grade: Celula[][] = Array.from({ length: 34 }, () => []);
        for (const [a1, valor] of this.abas.get(i.split("'")[1] ?? '') ?? []) {
          const m = /^([A-Z]+)(\d+)$/.exec(a1);
          const linha = grade[Number(m?.[2]) - 1];
          if (linha) linha[indiceColuna(m?.[1] ?? '')] = valor;
        }
        return grade;
      }),
    );
  }

  escreverCelulas(
    valores: readonly { intervalo: string; valor: string | number }[],
  ): Promise<void> {
    this.gravacoes++;
    for (const { intervalo, valor } of valores) {
      this.por(intervalo.split("'")[1] ?? '', intervalo.split('!')[1] ?? '', valor);
    }
    return Promise.resolve();
  }

  duplicarAba(): Promise<number> {
    return Promise.reject(new Error('não usado'));
  }

  apagarAba(): Promise<void> {
    return Promise.reject(new Error('não usado'));
  }
}
