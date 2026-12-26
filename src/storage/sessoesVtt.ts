import type { Acontecimento } from '@coalizao/compartilhado/mensagens.ts';
import type { Banco } from './banco.ts';

export type TipoDeAcontecimento = Acontecimento['tipo'] | 'combate';

export interface AcontecimentoVtt {
  tipo: TipoDeAcontecimento;
  titulo: string;
  criadoEm: number;
}

export interface SessaoVtt {
  id: number;
  mesa: string;
  abertaEm: number;
  vistaEm: number;
  fechada: boolean;
  jogadores: string[];
  avisoId: string | null;
  historiaId: string | null;
  texto: string | null;
}

export interface SessaoContada {
  mesa: string;
  em: number;
  texto: string;
}

interface Linha {
  id: number;
  mesa_id: string;
  aberta_em: number;
  vista_em: number;
  fechada: number;
  jogadores: string;
  aviso_id: string | null;
  historia_id: string | null;
  texto: string | null;
}

const paraSessao = (l: Linha): SessaoVtt => ({
  id: l.id,
  mesa: l.mesa_id,
  abertaEm: l.aberta_em,
  vistaEm: l.vista_em,
  fechada: l.fechada === 1,
  jogadores: JSON.parse(l.jogadores) as string[],
  avisoId: l.aviso_id,
  historiaId: l.historia_id,
  texto: l.texto,
});

export class SessoesVtt {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  private linha(sql: string, ...valores: (string | number)[]): SessaoVtt | undefined {
    const linha = this.db.prepare(sql).get(...valores) as Linha | undefined;
    return linha && paraSessao(linha);
  }

  obter(id: number): SessaoVtt | undefined {
    return this.linha('SELECT * FROM sessoes_vtt WHERE id = ?', id);
  }

  ultima(mesa: string): SessaoVtt | undefined {
    return this.linha('SELECT * FROM sessoes_vtt WHERE mesa_id = ? ORDER BY id DESC LIMIT 1', mesa);
  }

  aberta(mesa: string): SessaoVtt | undefined {
    return this.linha('SELECT * FROM sessoes_vtt WHERE mesa_id = ? AND fechada = 0', mesa);
  }

  abrir(mesa: string): SessaoVtt {
    const agora = this.agora();
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO sessoes_vtt (mesa_id, aberta_em, vista_em) VALUES (?, ?, ?)')
      .run(mesa, agora, agora);
    const sessao = this.obter(Number(lastInsertRowid));
    if (!sessao) throw new Error('A sessão não foi guardada.');
    return sessao;
  }

  marcar(id: number, jogadores: readonly string[]): void {
    const todos = new Set([...(this.obter(id)?.jogadores ?? []), ...jogadores]);
    this.db
      .prepare('UPDATE sessoes_vtt SET vista_em = ?, jogadores = ? WHERE id = ?')
      .run(this.agora(), JSON.stringify([...todos]), id);
  }

  fechar(id: number): void {
    this.db.prepare('UPDATE sessoes_vtt SET fechada = 1 WHERE id = ?').run(id);
  }

  apagar(id: number): void {
    this.db.prepare('DELETE FROM sessoes_vtt WHERE id = ?').run(id);
  }

  guardarAviso(id: number, mensagemId: string | null): void {
    this.db.prepare('UPDATE sessoes_vtt SET aviso_id = ? WHERE id = ?').run(mensagemId, id);
  }

  guardarHistoria(id: number, mensagemId: string | null): void {
    this.db.prepare('UPDATE sessoes_vtt SET historia_id = ? WHERE id = ?').run(mensagemId, id);
  }

  contar(id: number, texto: string | null, aprovadoPor: string): void {
    this.db
      .prepare('UPDATE sessoes_vtt SET texto = ?, aprovado_por = ?, aprovado_em = ? WHERE id = ?')
      .run(texto, aprovadoPor, this.agora(), id);
  }

  registrar(id: number, tipo: TipoDeAcontecimento, titulo: string): void {
    this.db
      .prepare(
        'INSERT INTO acontecimentos_vtt (sessao_id, tipo, titulo, criado_em) VALUES (?, ?, ?, ?)',
      )
      .run(id, tipo, titulo, this.agora());
  }

  acontecimentos(id: number): AcontecimentoVtt[] {
    const linhas = this.db
      .prepare(
        `SELECT tipo, titulo, criado_em AS criadoEm FROM acontecimentos_vtt
         WHERE sessao_id = ? ORDER BY id`,
      )
      .all(id);
    return linhas as unknown as AcontecimentoVtt[];
  }

  rolagens({ mesa, abertaEm, vistaEm }: SessaoVtt): number {
    const linha = this.db
      .prepare(
        'SELECT COUNT(*) AS total FROM rolagens_vtt WHERE mesa_id = ? AND criado_em BETWEEN ? AND ?',
      )
      .get(mesa, abertaEm, vistaEm) as { total: number };
    return linha.total;
  }

  contadas(guildId: string): SessaoContada[] {
    const linhas = this.db
      .prepare(
        `SELECT m.nome AS mesa, s.aberta_em AS em, s.texto FROM sessoes_vtt s
         JOIN mesas_vtt m ON m.id = s.mesa_id
         WHERE m.guild_id = ? AND s.texto IS NOT NULL ORDER BY s.aberta_em DESC`,
      )
      .all(guildId);
    return linhas as unknown as SessaoContada[];
  }

  limpar(idadeMs: number): void {
    this.db
      .prepare('DELETE FROM sessoes_vtt WHERE texto IS NULL AND fechada = 1 AND aberta_em < ?')
      .run(this.agora() - idadeMs);
  }
}
