import { chaveBusca } from '../core/text.ts';
import { transacao, type Banco } from './banco.ts';

export type StatusVinculo = 'pendente' | 'aprovado';

export interface Vinculo {
  guildId: string;
  usuarioId: string;
  aba: string;
  status: StatusVinculo;
  ativo: boolean;
  pedidoEm: number;
  aprovadoPor: string | null;
  aprovadoEm: number | null;
}

/** Vínculo recusado por regra do jogo (aba de outro jogador, pedido inexistente…). */
export class ErroVinculo extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroVinculo';
  }
}

interface Linha {
  guild_id: string;
  usuario_id: string;
  aba: string;
  status: StatusVinculo;
  ativo: number;
  pedido_em: number;
  aprovado_por: string | null;
  aprovado_em: number | null;
}

const paraVinculo = (l: Linha): Vinculo => ({
  guildId: l.guild_id,
  usuarioId: l.usuario_id,
  aba: l.aba,
  status: l.status,
  ativo: l.ativo === 1,
  pedidoEm: l.pedido_em,
  aprovadoPor: l.aprovado_por,
  aprovadoEm: l.aprovado_em,
});

/**
 * Liga usuários do Discord a abas de personagem.
 * Fluxo: o jogador pede (`solicitar`), o mestre aprova (`aprovar`) — ou o mestre vincula direto.
 * Cada aba pertence a no máximo um usuário aprovado por servidor; cada usuário tem um personagem ativo.
 */
export class Vinculos {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  private dono(guildId: string, aba: string): Linha | undefined {
    return this.db
      .prepare(
        `SELECT * FROM vinculos WHERE guild_id = ? AND chave_aba = ? AND status = 'aprovado'`,
      )
      .get(guildId, chaveBusca(aba)) as Linha | undefined;
  }

  private buscar(guildId: string, usuarioId: string, aba: string): Linha | undefined {
    return this.db
      .prepare(`SELECT * FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND chave_aba = ?`)
      .get(guildId, usuarioId, chaveBusca(aba)) as Linha | undefined;
  }

  /** Jogador pede para ser dono de uma aba. Idempotente. */
  solicitar(guildId: string, usuarioId: string, aba: string): Vinculo {
    const dono = this.dono(guildId, aba);
    if (dono && dono.usuario_id !== usuarioId) {
      throw new ErroVinculo(`O personagem "${aba}" já está vinculado a outro jogador.`);
    }
    const existente = this.buscar(guildId, usuarioId, aba);
    if (existente) return paraVinculo(existente);
    this.db
      .prepare(
        `INSERT INTO vinculos (guild_id, usuario_id, aba, chave_aba, status, pedido_em)
         VALUES (?, ?, ?, ?, 'pendente', ?)`,
      )
      .run(guildId, usuarioId, aba, chaveBusca(aba), this.agora());
    return this.exigir(guildId, usuarioId, aba);
  }

  /**
   * Mestre aprova um pedido ou vincula direto. Outros pedidos pendentes para a mesma aba são
   * descartados. Se o jogador ainda não tem personagem ativo, este vira o ativo.
   */
  aprovar(guildId: string, usuarioId: string, aba: string, mestreId: string): Vinculo {
    return transacao(this.db, () => {
      const dono = this.dono(guildId, aba);
      if (dono && dono.usuario_id !== usuarioId) {
        throw new ErroVinculo(
          `O personagem "${aba}" já está vinculado a outro jogador. Desvincule antes.`,
        );
      }
      const chave = chaveBusca(aba);
      const agora = this.agora();
      this.db
        .prepare(
          `INSERT INTO vinculos (guild_id, usuario_id, aba, chave_aba, status, pedido_em, aprovado_por, aprovado_em)
           VALUES (?, ?, ?, ?, 'aprovado', ?, ?, ?)
           ON CONFLICT (guild_id, usuario_id, chave_aba)
           DO UPDATE SET status = 'aprovado', aba = excluded.aba,
                         aprovado_por = excluded.aprovado_por, aprovado_em = excluded.aprovado_em`,
        )
        .run(guildId, usuarioId, aba, chave, agora, mestreId, agora);
      this.db
        .prepare(
          `DELETE FROM vinculos WHERE guild_id = ? AND chave_aba = ? AND usuario_id <> ? AND status = 'pendente'`,
        )
        .run(guildId, chave, usuarioId);
      if (!this.ativo(guildId, usuarioId)) this.definirAtivo(guildId, usuarioId, aba);
      return this.exigir(guildId, usuarioId, aba);
    });
  }

  /** Remove um vínculo (aprovado ou pendente). Devolve se havia algo para remover. */
  remover(guildId: string, usuarioId: string, aba: string): boolean {
    return transacao(this.db, () => {
      const r = this.db
        .prepare(`DELETE FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND chave_aba = ?`)
        .run(guildId, usuarioId, chaveBusca(aba));
      // Se removeu o ativo, o personagem aprovado mais antigo assume.
      if (!this.ativo(guildId, usuarioId)) {
        const proximo = this.personagens(guildId, usuarioId)[0];
        if (proximo) this.definirAtivo(guildId, usuarioId, proximo.aba);
      }
      return Number(r.changes) > 0;
    });
  }

  /** Troca o personagem ativo do jogador (precisa estar aprovado). */
  definirAtivo(guildId: string, usuarioId: string, aba: string): Vinculo {
    const v = this.buscar(guildId, usuarioId, aba);
    if (v?.status !== 'aprovado') {
      throw new ErroVinculo(`Você não tem o personagem "${aba}" vinculado.`);
    }
    transacao(this.db, () => {
      this.db
        .prepare(
          `UPDATE vinculos SET ativo = 0 WHERE guild_id = ? AND usuario_id = ? AND ativo = 1`,
        )
        .run(guildId, usuarioId);
      this.db
        .prepare(
          `UPDATE vinculos SET ativo = 1 WHERE guild_id = ? AND usuario_id = ? AND chave_aba = ?`,
        )
        .run(guildId, usuarioId, chaveBusca(aba));
    });
    return this.exigir(guildId, usuarioId, aba);
  }

  /** Personagem ativo do jogador, se houver. */
  ativo(guildId: string, usuarioId: string): Vinculo | undefined {
    const l = this.db
      .prepare(`SELECT * FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND ativo = 1`)
      .get(guildId, usuarioId) as Linha | undefined;
    return l && paraVinculo(l);
  }

  /** Personagens aprovados do jogador, do mais antigo para o mais novo. */
  personagens(guildId: string, usuarioId: string): Vinculo[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND status = 'aprovado'
           ORDER BY aprovado_em, aba`,
        )
        .all(guildId, usuarioId) as unknown as Linha[]
    ).map(paraVinculo);
  }

  /** Dono aprovado de uma aba. */
  donoDe(guildId: string, aba: string): Vinculo | undefined {
    const l = this.dono(guildId, aba);
    return l && paraVinculo(l);
  }

  pendentes(guildId: string): Vinculo[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM vinculos WHERE guild_id = ? AND status = 'pendente' ORDER BY pedido_em`,
        )
        .all(guildId) as unknown as Linha[]
    ).map(paraVinculo);
  }

  todos(guildId: string): Vinculo[] {
    return (
      this.db
        .prepare(`SELECT * FROM vinculos WHERE guild_id = ? AND status = 'aprovado' ORDER BY aba`)
        .all(guildId) as unknown as Linha[]
    ).map(paraVinculo);
  }

  private exigir(guildId: string, usuarioId: string, aba: string): Vinculo {
    const l = this.buscar(guildId, usuarioId, aba);
    if (!l) throw new Error('vínculo sumiu durante a operação');
    return paraVinculo(l);
  }
}
