import type { Banco } from './banco.ts';

/** Provedor de IA que cada pessoa quer tentar primeiro (sem linha = ordem automática). */
export class PreferenciasIa {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  obter(usuarioId: string): string | null {
    const l = this.db
      .prepare('SELECT provedor FROM preferencias_ia WHERE usuario_id = ?')
      .get(usuarioId) as { provedor: string } | undefined;
    return l?.provedor ?? null;
  }

  /** `null` volta para a ordem automática. */
  definir(usuarioId: string, provedor: string | null): void {
    if (provedor === null) {
      this.db.prepare('DELETE FROM preferencias_ia WHERE usuario_id = ?').run(usuarioId);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO preferencias_ia (usuario_id, provedor, atualizado_em) VALUES (?, ?, ?)
         ON CONFLICT (usuario_id) DO UPDATE SET provedor = excluded.provedor,
           atualizado_em = excluded.atualizado_em`,
      )
      .run(usuarioId, provedor, this.agora());
  }
}
