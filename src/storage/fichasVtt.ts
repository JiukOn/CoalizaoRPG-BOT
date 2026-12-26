import type { Memoria } from '@coalizao/compartilhado/troca.ts';
import { transacao, type Banco } from './banco.ts';

export interface ParDeFichas {
  heroi: string;
  nome: string;
  aba: string;
  memoria: Memoria;
}

type Linha = Omit<ParDeFichas, 'memoria'> & { memoria: string };

export class FichasVtt {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  daMesa(mesa: string): ParDeFichas[] {
    const linhas = this.db
      .prepare('SELECT heroi, nome, aba, memoria FROM fichas_vtt WHERE mesa_id = ? ORDER BY nome')
      .all(mesa) as unknown as Linha[];
    return linhas.map((l) => ({ ...l, memoria: JSON.parse(l.memoria) as Memoria }));
  }

  ligar(mesa: string, par: ParDeFichas): void {
    transacao(this.db, () => {
      this.db
        .prepare('DELETE FROM fichas_vtt WHERE mesa_id = ? AND (heroi = ? OR aba = ?)')
        .run(mesa, par.heroi, par.aba);
      this.db
        .prepare(
          `INSERT INTO fichas_vtt (mesa_id, heroi, nome, aba, memoria, criado_em)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(mesa, par.heroi, par.nome, par.aba, JSON.stringify(par.memoria), this.agora());
    });
  }

  lembrar(mesa: string, heroi: string, memoria: Memoria): void {
    this.db
      .prepare('UPDATE fichas_vtt SET memoria = ? WHERE mesa_id = ? AND heroi = ?')
      .run(JSON.stringify(memoria), mesa, heroi);
  }

  desligar(mesa: string, heroi: string): void {
    this.db.prepare('DELETE FROM fichas_vtt WHERE mesa_id = ? AND heroi = ?').run(mesa, heroi);
  }
}
