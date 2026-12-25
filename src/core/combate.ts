import type { Atributo } from './atributos.ts';
import { proximoTurno } from './iniciativa.ts';
import { chaveBusca } from './text.ts';
import type { EntradaIniciativa } from './testes.ts';

export interface EfeitoAtivo {
  nome: string;
  turnos: number | null;
  poupa?: boolean | undefined;
}

export interface Combatente extends EntradaIniciativa {
  usuarioId?: string | undefined;
  inimigo?: boolean | undefined;
  defesas?: Partial<Record<Atributo, number>> | undefined;
  vida?: number | undefined;
  dano?: number | undefined;
  efeitos?: EfeitoAtivo[] | undefined;
}

export interface Combate {
  participantes: Combatente[];
  turno: number;
  rodada: number;
}

export const ANTES_DO_PRIMEIRO_TURNO = -1;
export const MAXIMO_EFEITOS = 6;

export const posicaoDaVez = (turno: number) => Math.max(turno, 0);

export function acharCombatente<T extends { nome: string }>(
  lista: readonly T[],
  nome: string,
): T | undefined {
  const chave = chaveBusca(nome);
  return lista.find((p) => chaveBusca(p.nome) === chave);
}

function trocar(c: Combate, alvo: Combatente, mudanca: Partial<Combatente>): Combate {
  return {
    ...c,
    participantes: c.participantes.map((p) => (p === alvo ? { ...p, ...mudanca } : p)),
  };
}

export type TipoDano = 'fisico' | 'energetico' | 'direto';

export function reducaoDe(alvo: Combatente, tipo: TipoDano): number | null {
  if (tipo === 'direto') return 0;
  const bonus = alvo.defesas?.[tipo === 'fisico' ? 'FRC' : 'RES'];
  return bonus === undefined ? null : Math.max(0, bonus);
}

export function ferir(
  c: Combate,
  alvo: Combatente,
  valor: number,
  reducao: number,
): { combate: Combate; sofrido: number; total: number; caiu: boolean } {
  const sofrido = Math.max(0, valor - reducao);
  const total = (alvo.dano ?? 0) + sofrido;
  return {
    combate: trocar(c, alvo, { dano: total }),
    sofrido,
    total,
    caiu: alvo.vida !== undefined && total >= alvo.vida,
  };
}

export function curar(
  c: Combate,
  alvo: Combatente,
  valor: number,
): { combate: Combate; curado: number; total: number } {
  const antes = alvo.dano ?? 0;
  const total = Math.max(0, antes - valor);
  return { combate: trocar(c, alvo, { dano: total }), curado: antes - total, total };
}

export function porEfeito(
  c: Combate,
  alvo: Combatente,
  nome: string,
  turnos: number | null,
): Combate | null {
  const outros = (alvo.efeitos ?? []).filter((e) => chaveBusca(e.nome) !== chaveBusca(nome));
  if (outros.length >= MAXIMO_EFEITOS) return null;
  const naVez = c.participantes[c.turno] === alvo && turnos !== null;
  const efeito: EfeitoAtivo = naVez ? { nome, turnos, poupa: true } : { nome, turnos };
  return trocar(c, alvo, { efeitos: [...outros, efeito] });
}

export function tirarEfeito(c: Combate, alvo: Combatente, nome: string): Combate | null {
  const efeitos = alvo.efeitos ?? [];
  const restantes = efeitos.filter((e) => chaveBusca(e.nome) !== chaveBusca(nome));
  return restantes.length === efeitos.length ? null : trocar(c, alvo, { efeitos: restantes });
}

export function passarVez(c: Combate): {
  combate: Combate;
  novaRodada: boolean;
  acabaram: { nome: string; efeito: string }[];
} {
  const vez = posicaoDaVez(c.turno);
  const saindo = c.participantes[vez];
  const { turno, novaRodada } = proximoTurno(vez, c.participantes.length);
  const acabaram: { nome: string; efeito: string }[] = [];
  let combate = { ...c, turno, rodada: c.rodada + (novaRodada ? 1 : 0) };
  if (saindo?.efeitos?.length) {
    const efeitos = saindo.efeitos.flatMap((e) => {
      if (e.turnos === null) return [e];
      if (e.poupa) return [{ nome: e.nome, turnos: e.turnos }];
      if (e.turnos > 1) return [{ ...e, turnos: e.turnos - 1 }];
      acabaram.push({ nome: saindo.nome, efeito: e.nome });
      return [];
    });
    combate = trocar(combate, saindo, { efeitos });
  }
  return { combate, novaRodada, acabaram };
}

export function tirarCombatente(c: Combate, alvo: Combatente): Combate {
  const indice = c.participantes.indexOf(alvo);
  const participantes = c.participantes.filter((p) => p !== alvo);
  if (participantes.length === 0) {
    return { participantes, turno: ANTES_DO_PRIMEIRO_TURNO, rodada: c.rodada };
  }
  const turno = indice < c.turno ? c.turno - 1 : c.turno;
  return turno >= participantes.length
    ? { participantes, turno: 0, rodada: c.rodada + 1 }
    : { participantes, turno, rodada: c.rodada };
}
