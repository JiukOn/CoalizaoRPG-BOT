import { z } from 'zod';
import { ATRIBUTOS } from '../core/atributos.ts';
import type { Combate } from '../core/combate.ts';
import type { Banco } from './banco.ts';

// ---------------------------------------------------------------------------
// Iniciativa por canal
// ---------------------------------------------------------------------------

const participanteSchema = z.object({
  nome: z.string(),
  bonus: z.number(),
  rolagem: z.number(),
  resultado: z.number(),
  usuarioId: z.string().optional(),
  inimigo: z.boolean().optional(),
  defesas: z.partialRecord(z.enum(ATRIBUTOS), z.number()).optional(),
  vida: z.number().optional(),
  dano: z.number().optional(),
  efeitos: z
    .array(
      z.object({
        nome: z.string(),
        turnos: z.number().nullable(),
        poupa: z.boolean().optional(),
      }),
    )
    .optional(),
});

export interface EstadoIniciativa extends Combate {
  atualizadoEm: number;
}

/** Ordem de iniciativa de cada canal, para sobreviver a reinícios do bot. */
export class Iniciativas {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  obter(guildId: string, canalId: string): EstadoIniciativa | undefined {
    const l = this.db
      .prepare(
        'SELECT dados, turno, rodada, atualizado_em FROM iniciativas WHERE guild_id = ? AND canal_id = ?',
      )
      .get(guildId, canalId) as
      { dados: string; turno: number; rodada: number; atualizado_em: number } | undefined;
    if (!l) return undefined;
    return {
      participantes: z.array(participanteSchema).parse(JSON.parse(l.dados)),
      turno: l.turno,
      rodada: l.rodada,
      atualizadoEm: l.atualizado_em,
    };
  }

  salvar(
    guildId: string,
    canalId: string,
    estado: Omit<Combate, 'rodada'> & { rodada?: number },
  ): void {
    this.db
      .prepare(
        `INSERT INTO iniciativas (guild_id, canal_id, dados, turno, rodada, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, canal_id)
         DO UPDATE SET dados = excluded.dados, turno = excluded.turno, rodada = excluded.rodada, atualizado_em = excluded.atualizado_em`,
      )
      .run(
        guildId,
        canalId,
        JSON.stringify(estado.participantes),
        estado.turno,
        estado.rodada ?? 1,
        this.agora(),
      );
  }

  encerrar(guildId: string, canalId: string): boolean {
    const r = this.db
      .prepare('DELETE FROM iniciativas WHERE guild_id = ? AND canal_id = ?')
      .run(guildId, canalId);
    return Number(r.changes) > 0;
  }

  /** Apaga iniciativas esquecidas há mais de `idadeMs`. */
  limpar(idadeMs: number): number {
    const r = this.db
      .prepare('DELETE FROM iniciativas WHERE atualizado_em < ?')
      .run(this.agora() - idadeMs);
    return Number(r.changes);
  }
}

// ---------------------------------------------------------------------------
// Memória curta do Oráculo
// ---------------------------------------------------------------------------

export type PapelMensagem = 'usuario' | 'oraculo';

export interface MensagemMemoria {
  papel: PapelMensagem;
  texto: string;
  criadoEm: number;
}

export interface OpcoesMemoria {
  /** Quantas mensagens guardar por usuário. */
  limite?: number;
  /** Depois de quanto tempo uma mensagem é esquecida. */
  validadeMs?: number;
}

/** Últimas trocas de cada usuário com o Oráculo, com limite e validade. */
export class MemoriaOraculo {
  private readonly db: Banco;
  private readonly agora: () => number;
  readonly limite: number;
  readonly validadeMs: number;

  constructor(db: Banco, opcoes: OpcoesMemoria = {}, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
    // 10 trocas de pergunta e resposta, por até 24 horas. As antigas vão resumidas para a IA.
    this.limite = opcoes.limite ?? 20;
    this.validadeMs = opcoes.validadeMs ?? 24 * 60 * 60_000;
  }

  adicionar(guildId: string, usuarioId: string, papel: PapelMensagem, texto: string): void {
    this.db
      .prepare(
        'INSERT INTO memoria_oraculo (guild_id, usuario_id, papel, texto, criado_em) VALUES (?, ?, ?, ?, ?)',
      )
      .run(guildId, usuarioId, papel, texto, this.agora());
    // Mantém só as `limite` mais recentes desse usuário.
    this.db
      .prepare(
        `DELETE FROM memoria_oraculo WHERE guild_id = ? AND usuario_id = ? AND id NOT IN (
           SELECT id FROM memoria_oraculo WHERE guild_id = ? AND usuario_id = ?
           ORDER BY id DESC LIMIT ?)`,
      )
      .run(guildId, usuarioId, guildId, usuarioId, this.limite);
  }

  /** Mensagens válidas do usuário, da mais antiga para a mais nova. */
  historico(guildId: string, usuarioId: string): MensagemMemoria[] {
    const linhas = this.db
      .prepare(
        `SELECT papel, texto, criado_em FROM memoria_oraculo
         WHERE guild_id = ? AND usuario_id = ? AND criado_em >= ? ORDER BY id`,
      )
      .all(guildId, usuarioId, this.agora() - this.validadeMs) as unknown as {
      papel: PapelMensagem;
      texto: string;
      criado_em: number;
    }[];
    return linhas.map((l) => ({ papel: l.papel, texto: l.texto, criadoEm: l.criado_em }));
  }

  esquecer(guildId: string, usuarioId: string): void {
    this.db
      .prepare('DELETE FROM memoria_oraculo WHERE guild_id = ? AND usuario_id = ?')
      .run(guildId, usuarioId);
  }

  /** Apaga mensagens vencidas de todos os usuários. */
  limpar(): number {
    const r = this.db
      .prepare('DELETE FROM memoria_oraculo WHERE criado_em < ?')
      .run(this.agora() - this.validadeMs);
    return Number(r.changes);
  }
}

// ---------------------------------------------------------------------------
// Auditoria
// ---------------------------------------------------------------------------

export interface EntradaAuditoria {
  guildId: string;
  usuarioId: string;
  /** Ex.: "ficha.editar", "vinculo.aprovar", "config.ia". */
  acao: string;
  alvo?: string;
  /** Dados extras (valor antigo/novo…). Nunca coloque segredos aqui. */
  detalhes?: Record<string, unknown>;
}

export interface RegistroAuditoria extends Required<Omit<EntradaAuditoria, 'alvo' | 'detalhes'>> {
  id: number;
  alvo: string | null;
  detalhes: Record<string, unknown> | null;
  criadoEm: number;
}

/** Registro de quem alterou o quê (fichas, vínculos, configurações). */
export class Auditoria {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  registrar(e: EntradaAuditoria): void {
    this.db
      .prepare(
        'INSERT INTO auditoria (guild_id, usuario_id, acao, alvo, detalhes, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        e.guildId,
        e.usuarioId,
        e.acao,
        e.alvo ?? null,
        e.detalhes ? JSON.stringify(e.detalhes) : null,
        this.agora(),
      );
  }

  recentes(guildId: string, limite = 20, alvo?: string): RegistroAuditoria[] {
    const linhas = this.db
      .prepare(
        `SELECT * FROM auditoria WHERE guild_id = ? AND (? IS NULL OR alvo = ?)
         ORDER BY id DESC LIMIT ?`,
      )
      .all(guildId, alvo ?? null, alvo ?? null, limite) as unknown as {
      id: number;
      guild_id: string;
      usuario_id: string;
      acao: string;
      alvo: string | null;
      detalhes: string | null;
      criado_em: number;
    }[];
    return linhas.map((l) => ({
      id: l.id,
      guildId: l.guild_id,
      usuarioId: l.usuario_id,
      acao: l.acao,
      alvo: l.alvo,
      detalhes: l.detalhes ? (JSON.parse(l.detalhes) as Record<string, unknown>) : null,
      criadoEm: l.criado_em,
    }));
  }

  /** Quantas vezes o usuário fez `acao` no servidor nos últimos `janelaMs`. */
  contar(guildId: string, usuarioId: string, acao: string, janelaMs: number): number {
    return (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM auditoria
           WHERE guild_id = ? AND usuario_id = ? AND acao = ? AND criado_em > ?`,
        )
        .get(guildId, usuarioId, acao, this.agora() - janelaMs) as { n: number }
    ).n;
  }

  /** Apaga registros mais velhos que `idadeMs`. */
  limpar(idadeMs: number): number {
    const r = this.db
      .prepare('DELETE FROM auditoria WHERE criado_em < ?')
      .run(this.agora() - idadeMs);
    return Number(r.changes);
  }
}
