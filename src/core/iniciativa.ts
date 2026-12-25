import type { Participante } from './testes.ts';
import { chaveBusca } from './text.ts';

export const MAXIMO_PARTICIPANTES = 25;

/**
 * Lê uma lista de participantes como "Lobo +2, Goblin -1, Orc".
 * Sem número, o bônus é 0. Devolve `null` se algum item for inválido.
 */
export function lerParticipantes(texto: string): Participante[] | null {
  const partes = texto
    .split(/[,;\n]/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (partes.length === 0 || partes.length > MAXIMO_PARTICIPANTES) return null;
  const lista: Participante[] = [];
  for (const parte of partes) {
    const m = /^(.*?)\s*([+-]\s*\d{1,2})?$/.exec(parte);
    const nome = m?.[1]?.trim() ?? '';
    if (nome === '' || nome.length > 40) return null;
    lista.push({ nome, bonus: m?.[2] ? Number(m[2].replace(/\s/g, '')) : 0 });
  }
  return lista;
}

export function numerarRepetidos<T extends Participante>(
  novos: readonly T[],
  jaNaOrdem: readonly Participante[] = [],
): T[] {
  const usados = new Set(jaNaOrdem.map((p) => chaveBusca(p.nome)));
  return novos.map((p) => {
    let nome = p.nome;
    for (let n = 2; usados.has(chaveBusca(nome)); n++) nome = `${p.nome} ${n}`;
    usados.add(chaveBusca(nome));
    return { ...p, nome };
  });
}

/** Próximo turno, voltando ao início ao fim da rodada. */
export function proximoTurno(turno: number, total: number): { turno: number; novaRodada: boolean } {
  if (total <= 0) return { turno: 0, novaRodada: false };
  const proximo = turno + 1;
  return proximo >= total ? { turno: 0, novaRodada: true } : { turno: proximo, novaRodada: false };
}
