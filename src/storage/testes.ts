import type { Atributo } from '../core/atributos.ts';
import type { Modo } from '../core/dados.ts';
import type { Banco } from './banco.ts';

export interface TestePedido {
  id: number;
  guildId: string;
  atributo: Atributo;
  dificuldade: number;
  modo: Modo;
  motivo: string | null;
  alvoId: string | null;
  criadoEm: number;
}

interface Linha {
  id: number;
  guild_id: string;
  atributo: string;
  dificuldade: number;
  modo: string;
  motivo: string | null;
  alvo_id: string | null;
  criado_em: number;
}

export class TestesPedidos {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  criar(t: Omit<TestePedido, 'id' | 'criadoEm'>): number {
    const r = this.db
      .prepare(
        `INSERT INTO testes_pedidos (guild_id, atributo, dificuldade, modo, motivo, alvo_id, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(t.guildId, t.atributo, t.dificuldade, t.modo, t.motivo, t.alvoId, this.agora());
    return Number(r.lastInsertRowid);
  }

  obter(guildId: string, id: number): TestePedido | undefined {
    const l = this.db
      .prepare('SELECT * FROM testes_pedidos WHERE guild_id = ? AND id = ?')
      .get(guildId, id) as Linha | undefined;
    return (
      l && {
        id: l.id,
        guildId: l.guild_id,
        atributo: l.atributo as Atributo,
        dificuldade: l.dificuldade,
        modo: l.modo as Modo,
        motivo: l.motivo,
        alvoId: l.alvo_id,
        criadoEm: l.criado_em,
      }
    );
  }

  jaRolou(id: number, usuarioId: string): boolean {
    return (
      this.db
        .prepare('SELECT 1 FROM testes_rolados WHERE teste_id = ? AND usuario_id = ?')
        .get(id, usuarioId) !== undefined
    );
  }

  marcarRolado(id: number, usuarioId: string): boolean {
    const r = this.db
      .prepare(
        'INSERT INTO testes_rolados (teste_id, usuario_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
      )
      .run(id, usuarioId);
    return Number(r.changes) > 0;
  }

  limpar(idadeMs: number): void {
    this.db.prepare('DELETE FROM testes_pedidos WHERE criado_em < ?').run(this.agora() - idadeMs);
  }
}
