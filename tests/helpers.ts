import type { Rng } from '../src/core/dados.ts';

/** RNG que devolve os valores na ordem dada e falha se algum sair do intervalo pedido. */
export function rngFixo(...valores: number[]): Rng {
  let i = 0;
  return (min, max) => {
    const v = valores[i++];
    if (v === undefined) throw new Error('rngFixo: acabaram os valores');
    if (v < min || v > max) throw new Error(`rngFixo: ${v} fora de [${min}, ${max}]`);
    return v;
  };
}
