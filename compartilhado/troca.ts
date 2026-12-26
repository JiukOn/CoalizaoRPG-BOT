import { ehDeLista, mesmoValor, type Campos, type Mudanca, type Valor } from './ficha.ts';

export type Lado = 'planilha' | 'vtt';

export interface Recusa {
  lado: Lado;
  valor: Valor;
  motivo: string;
}

export interface Memoria {
  nova: boolean;
  combinado: Campos;
  pendentes: string[];
  aceitos: string[];
  recusados: Record<string, Recusa>;
}

export interface Duvida {
  campo: string;
  planilha: Valor;
  vtt: Valor;
}

export interface Troca {
  memoria: Memoria;
  paraPlanilha: Mudanca[];
  paraVtt: Mudanca[];
  duvidas: Duvida[];
}

export const MUITAS_MUDANCAS = 15;

export const memoriaNova = (): Memoria => ({
  nova: true,
  combinado: {},
  pendentes: [],
  aceitos: [],
  recusados: {},
});

const ler = (campos: Campos, campo: string): Valor | undefined =>
  Object.hasOwn(campos, campo) ? campos[campo] : ehDeLista(campo) ? null : undefined;

const esquecer = (registro: object, campo: string) => Reflect.deleteProperty(registro, campo);

export function comparar(antes: Memoria, planilha: Campos, vtt: Campos): Troca {
  const combinado = { ...antes.combinado };
  const recusados = { ...antes.recusados };
  const pendentes = new Set(antes.pendentes);
  const aceitos = new Set(antes.aceitos);
  const duvidas: Duvida[] = [];
  let paraPlanilha: Mudanca[] = [];
  let paraVtt: Mudanca[] = [];

  const perguntar = (campo: string, p: Valor, v: Valor) => {
    duvidas.push({ campo, planilha: p, vtt: v });
  };

  for (const campo of new Set([
    ...Object.keys(planilha),
    ...Object.keys(vtt),
    ...Object.keys(combinado),
  ])) {
    const p = ler(planilha, campo);
    const v = ler(vtt, campo);
    if (p === undefined || v === undefined) continue;
    if (mesmoValor(campo, p, v)) {
      if (p === null) esquecer(combinado, campo);
      else combinado[campo] = p;
      pendentes.delete(campo);
      aceitos.delete(campo);
      esquecer(recusados, campo);
      continue;
    }
    const c = ler(combinado, campo);
    const primeiraVez = antes.nova || c === undefined;
    if (primeiraVez && v === '') {
      combinado[campo] = '';
      aceitos.add(campo);
    } else if (primeiraVez) pendentes.add(campo);
    if (pendentes.has(campo)) {
      perguntar(campo, p, v);
      continue;
    }
    const base = ler(combinado, campo) ?? null;
    const mudouPlanilha = !mesmoValor(campo, p, base);
    const mudouVtt = !mesmoValor(campo, v, base);
    if (mudouPlanilha && mudouVtt) {
      perguntar(campo, p, v);
      continue;
    }
    const [destino, lado, de, para]: [Mudanca[], Lado, Valor, Valor] = mudouPlanilha
      ? [paraVtt, 'vtt', v, p]
      : [paraPlanilha, 'planilha', p, v];
    const recusa = recusados[campo];
    if (recusa?.lado === lado && mesmoValor(campo, recusa.valor, para)) continue;
    esquecer(recusados, campo);
    destino.push({ campo, de, para });
  }

  const segurar = (mudancas: Mudanca[], lado: Lado): Mudanca[] => {
    const inesperadas = mudancas.filter((m) => !aceitos.has(m.campo));
    if (inesperadas.length <= MUITAS_MUDANCAS) return mudancas;
    for (const { campo, de, para } of inesperadas) {
      pendentes.add(campo);
      if (lado === 'vtt') perguntar(campo, para, de);
      else perguntar(campo, de, para);
    }
    return mudancas.filter((m) => aceitos.has(m.campo));
  };
  paraPlanilha = segurar(paraPlanilha, 'planilha');
  paraVtt = segurar(paraVtt, 'vtt');

  return {
    memoria: {
      nova: false,
      combinado,
      pendentes: [...pendentes],
      aceitos: [...aceitos],
      recusados,
    },
    paraPlanilha,
    paraVtt,
    duvidas,
  };
}

export function decidir(
  memoria: Memoria,
  planilha: Campos,
  vtt: Campos,
  escolhas: Record<string, Lado>,
): Memoria {
  const { memoria: atual, duvidas } = comparar(memoria, planilha, vtt);
  const combinado = { ...atual.combinado };
  const pendentes = new Set(atual.pendentes);
  const aceitos = new Set(atual.aceitos);
  const recusados = { ...atual.recusados };
  const emDuvida = new Set(duvidas.map((d) => d.campo));
  for (const [campo, vence] of Object.entries(escolhas)) {
    if (!emDuvida.has(campo)) continue;
    const perdedor = ler(vence === 'planilha' ? vtt : planilha, campo) ?? null;
    if (perdedor === null) esquecer(combinado, campo);
    else combinado[campo] = perdedor;
    pendentes.delete(campo);
    aceitos.add(campo);
    esquecer(recusados, campo);
  }
  return {
    nova: false,
    combinado,
    pendentes: [...pendentes],
    aceitos: [...aceitos],
    recusados,
  };
}

export function recusar(memoria: Memoria, campo: string, recusa: Recusa): Memoria {
  const recusados = { ...memoria.recusados, [campo]: recusa };
  return { ...memoria, recusados, aceitos: memoria.aceitos.filter((c) => c !== campo) };
}
