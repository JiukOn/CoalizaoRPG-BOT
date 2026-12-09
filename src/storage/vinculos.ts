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

/** Quantas contas do Discord podem estar ligadas à mesma ficha ao mesmo tempo. */
export const MAX_CONTAS_POR_FICHA = 2;

/** Vínculo recusado por regra do jogo (aba de outro jogador, pedido inexistente…). */
export class ErroVinculo extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroVinculo';
  }
}

/** A ficha já tem o máximo de contas; `contas` são os IDs atuais, para escolher qual substituir. */
export class ErroFichaCheia extends ErroVinculo {
  readonly contas: readonly string[];
  constructor(aba: string, contas: readonly string[]) {
    super(
      `O personagem "${aba}" já está ligado a ${contas.length} contas (${contas.map((c) => `<@${c}>`).join(', ')}).`,
    );
    this.name = 'ErroFichaCheia';
    this.contas = contas;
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
 * Fluxos: o jogador entra com o código da ficha (`entrar`); ou pede (`solicitar`) e o mestre
 * aprova (`aprovar`); ou o mestre vincula direto. Cada aba tem até `MAX_CONTAS_POR_FICHA`
 * contas aprovadas por servidor; cada usuário tem um personagem ativo.
 */
export class Vinculos {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  private donos(guildId: string, aba: string): Linha[] {
    return this.db
      .prepare(
        `SELECT * FROM vinculos WHERE guild_id = ? AND chave_aba = ? AND status = 'aprovado'
         ORDER BY aprovado_em`,
      )
      .all(guildId, chaveBusca(aba)) as unknown as Linha[];
  }

  /** Outras contas aprovadas na aba (sem contar `usuarioId`). */
  private outros(guildId: string, usuarioId: string, aba: string): string[] {
    return this.donos(guildId, aba)
      .map((l) => l.usuario_id)
      .filter((u) => u !== usuarioId);
  }

  /** Se a aba lotou, descarta os pedidos pendentes de outras pessoas. */
  private descartarPedidosSeCheia(guildId: string, aba: string): void {
    if (this.donos(guildId, aba).length < MAX_CONTAS_POR_FICHA) return;
    this.db
      .prepare(`DELETE FROM vinculos WHERE guild_id = ? AND chave_aba = ? AND status = 'pendente'`)
      .run(guildId, chaveBusca(aba));
  }

  /** Se o usuário ficou sem personagem ativo, o aprovado mais antigo assume. */
  private corrigirAtivo(guildId: string, usuarioId: string): void {
    if (this.ativo(guildId, usuarioId)) return;
    const proximo = this.personagens(guildId, usuarioId)[0];
    if (proximo) this.definirAtivo(guildId, usuarioId, proximo.aba);
  }

  private buscar(guildId: string, usuarioId: string, aba: string): Linha | undefined {
    return this.db
      .prepare(`SELECT * FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND chave_aba = ?`)
      .get(guildId, usuarioId, chaveBusca(aba)) as Linha | undefined;
  }

  /** Jogador pede para ser dono de uma aba. Idempotente. */
  solicitar(guildId: string, usuarioId: string, aba: string): Vinculo {
    if (this.outros(guildId, usuarioId, aba).length >= MAX_CONTAS_POR_FICHA) {
      throw new ErroVinculo(
        `O personagem "${aba}" já está ligado a ${MAX_CONTAS_POR_FICHA} contas. Peça ao mestre o código de acesso da ficha.`,
      );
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
   * Mestre aprova um pedido ou vincula direto. Se a aba lotar, os outros pedidos pendentes
   * são descartados. Se o jogador ainda não tem personagem ativo, este vira o ativo.
   */
  aprovar(guildId: string, usuarioId: string, aba: string, mestreId: string): Vinculo {
    return transacao(this.db, () => {
      const outros = this.outros(guildId, usuarioId, aba);
      if (outros.length >= MAX_CONTAS_POR_FICHA) throw new ErroFichaCheia(aba, outros);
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
      this.descartarPedidosSeCheia(guildId, aba);
      if (!this.ativo(guildId, usuarioId)) this.definirAtivo(guildId, usuarioId, aba);
      return this.exigir(guildId, usuarioId, aba);
    });
  }

  /**
   * Login com o código da ficha (o código já foi conferido por quem chama). Liga a conta à
   * ficha e a torna o personagem ativo. Se a ficha já tem o máximo de contas, lança
   * `ErroFichaCheia`, a menos que `substituir` aponte uma delas, que é desligada.
   */
  entrar(
    guildId: string,
    usuarioId: string,
    aba: string,
    substituir?: string,
  ): { vinculo: Vinculo; substituido: string | null } {
    return transacao(this.db, () => {
      const outros = this.outros(guildId, usuarioId, aba);
      let substituido: string | null = null;
      if (outros.length >= MAX_CONTAS_POR_FICHA) {
        if (!substituir || !outros.includes(substituir)) throw new ErroFichaCheia(aba, outros);
        this.remover(guildId, substituir, aba);
        substituido = substituir;
      }
      const agora = this.agora();
      this.db
        .prepare(
          `INSERT INTO vinculos (guild_id, usuario_id, aba, chave_aba, status, pedido_em, aprovado_por, aprovado_em)
           VALUES (?, ?, ?, ?, 'aprovado', ?, 'codigo', ?)
           ON CONFLICT (guild_id, usuario_id, chave_aba)
           DO UPDATE SET status = 'aprovado', aba = excluded.aba,
                         aprovado_por = COALESCE(vinculos.aprovado_por, 'codigo'),
                         aprovado_em = COALESCE(vinculos.aprovado_em, excluded.aprovado_em)`,
        )
        .run(guildId, usuarioId, aba, chaveBusca(aba), agora, agora);
      this.descartarPedidosSeCheia(guildId, aba);
      return { vinculo: this.definirAtivo(guildId, usuarioId, aba), substituido };
    });
  }

  /** Remove um vínculo (aprovado ou pendente). Devolve se havia algo para remover. */
  remover(guildId: string, usuarioId: string, aba: string): boolean {
    return transacao(this.db, () => {
      const r = this.db
        .prepare(`DELETE FROM vinculos WHERE guild_id = ? AND usuario_id = ? AND chave_aba = ?`)
        .run(guildId, usuarioId, chaveBusca(aba));
      // Se removeu o ativo, o personagem aprovado mais antigo assume.
      this.corrigirAtivo(guildId, usuarioId);
      return Number(r.changes) > 0;
    });
  }

  /** Troca o personagem ativo do jogador (precisa estar aprovado). */
  definirAtivo(guildId: string, usuarioId: string, aba: string): Vinculo {
    const v = this.buscar(guildId, usuarioId, aba);
    if (v?.status !== 'aprovado') {
      throw new ErroVinculo(`O personagem "${aba}" não está ligado à sua conta.`);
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

  /** Contas aprovadas de uma aba, da mais antiga para a mais nova. */
  donosDe(guildId: string, aba: string): Vinculo[] {
    return this.donos(guildId, aba).map(paraVinculo);
  }

  /** O usuário tem esta aba aprovada. */
  ehDono(guildId: string, usuarioId: string, aba: string): boolean {
    return this.buscar(guildId, usuarioId, aba)?.status === 'aprovado';
  }

  /** A aba ainda aceita mais uma conta. */
  temVaga(guildId: string, aba: string): boolean {
    return this.donos(guildId, aba).length < MAX_CONTAS_POR_FICHA;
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
