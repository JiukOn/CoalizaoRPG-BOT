import type { ConfigServidor } from '../storage/servidores.ts';

export type Papel = 'mestre' | 'jogador' | 'nenhum';

export interface Membro {
  /** Tem a permissão "Gerenciar servidor" (ou é administrador). */
  gerenciaServidor: boolean;
  cargos: ReadonlySet<string>;
}

/**
 * Mestre: quem gerencia o servidor ou tem o cargo de mestre configurado.
 * Jogador: quem tem o cargo de jogador; se nenhum cargo de jogador foi configurado, todos.
 */
export function papelDe(membro: Membro, config: ConfigServidor | undefined): Papel {
  if (membro.gerenciaServidor) return 'mestre';
  if (config?.cargoMestre && membro.cargos.has(config.cargoMestre)) return 'mestre';
  if (!config?.cargoJogador || membro.cargos.has(config.cargoJogador)) return 'jogador';
  return 'nenhum';
}

/** Limite simples de uso: no máximo `maximo` ações por usuário a cada `janelaMs`. */
export class LimiteUso {
  private readonly maximo: number;
  private readonly janelaMs: number;
  private readonly agora: () => number;
  private readonly usos = new Map<string, number[]>();

  constructor(maximo: number, janelaMs: number, agora: () => number = Date.now) {
    this.maximo = maximo;
    this.janelaMs = janelaMs;
    this.agora = agora;
  }

  /** Registra um uso; devolve quantos ms faltam para liberar, ou 0 se pode usar agora. */
  usar(chave: string): number {
    const agora = this.agora();
    const recentes = (this.usos.get(chave) ?? []).filter((t) => t > agora - this.janelaMs);
    if (recentes.length >= this.maximo) {
      this.usos.set(chave, recentes);
      return (recentes[0] ?? agora) + this.janelaMs - agora;
    }
    recentes.push(agora);
    this.usos.set(chave, recentes);
    return 0;
  }

  /** Esquece usuários sem uso recente (evita crescer sem limite). */
  limpar(): void {
    const corte = this.agora() - this.janelaMs;
    for (const [k, v] of this.usos) if (!v.some((t) => t > corte)) this.usos.delete(k);
  }
}
