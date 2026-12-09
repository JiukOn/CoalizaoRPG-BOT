import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { chaveBusca } from '../core/text.ts';
import type { Banco } from './banco.ts';

/** Sem letras e números fáceis de confundir (0/O, 1/I/L). */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TAMANHO = 12;

/** Código aleatório no formato XXXX-XXXX-XXXX (~59 bits). */
export function gerarCodigo(): string {
  let s = '';
  for (let i = 0; i < TAMANHO; i++) s += ALFABETO.charAt(randomInt(ALFABETO.length));
  return s.replace(/(.{4})(?=.)/g, '$1-');
}

/** Aceita o código com ou sem hífens, espaços ou minúsculas. */
export function normalizarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function resumo(codigo: string, sal: Buffer): Buffer {
  return scryptSync(normalizarCodigo(codigo), sal, 32);
}

export interface LimiteTentativas {
  maximo: number;
  janelaMs: number;
}

export const LIMITE_TENTATIVAS: LimiteTentativas = { maximo: 5, janelaMs: 15 * 60_000 };

/**
 * Códigos de acesso das fichas (o "login" do personagem) e o controle de tentativas erradas.
 * O código só existe em claro no momento em que é gerado e mostrado ao mestre.
 */
export class Acessos {
  private readonly db: Banco;
  private readonly agora: () => number;
  private readonly limite: LimiteTentativas;

  constructor(db: Banco, agora: () => number = Date.now, limite = LIMITE_TENTATIVAS) {
    this.db = db;
    this.agora = agora;
    this.limite = limite;
  }

  /** Gera um código novo para a ficha. O anterior deixa de valer. */
  gerar(guildId: string, aba: string, mestreId: string): string {
    const codigo = gerarCodigo();
    const sal = randomBytes(16);
    this.db
      .prepare(
        `INSERT INTO codigos_acesso (guild_id, chave_aba, aba, sal, hash, criado_por, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, chave_aba) DO UPDATE SET
           aba = excluded.aba, sal = excluded.sal, hash = excluded.hash,
           criado_por = excluded.criado_por, criado_em = excluded.criado_em`,
      )
      .run(guildId, chaveBusca(aba), aba, sal, resumo(codigo, sal), mestreId, this.agora());
    return codigo;
  }

  /** Apaga o código da ficha (ninguém mais entra com código até gerar outro). */
  revogar(guildId: string, aba: string): boolean {
    const r = this.db
      .prepare(`DELETE FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
      .run(guildId, chaveBusca(aba));
    return Number(r.changes) > 0;
  }

  tem(guildId: string, aba: string): boolean {
    return (
      this.db
        .prepare(`SELECT 1 FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
        .get(guildId, chaveBusca(aba)) !== undefined
    );
  }

  /** Confere o código em tempo constante. */
  conferir(guildId: string, aba: string, codigo: string): boolean {
    const l = this.db
      .prepare(`SELECT sal, hash FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
      .get(guildId, chaveBusca(aba)) as { sal: Uint8Array; hash: Uint8Array } | undefined;
    // Sem código cadastrado, calcula mesmo assim para não revelar pelo tempo de resposta.
    const sal = l ? Buffer.from(l.sal) : randomBytes(16);
    const calculado = resumo(codigo, sal);
    return l !== undefined && timingSafeEqual(calculado, Buffer.from(l.hash));
  }

  /** Quanto falta (ms) para o usuário poder tentar de novo; 0 se pode agora. */
  bloqueio(guildId: string, usuarioId: string): number {
    const corte = this.agora() - this.limite.janelaMs;
    const falhas = this.db
      .prepare(
        `SELECT criado_em FROM tentativas_acesso
         WHERE guild_id = ? AND usuario_id = ? AND criado_em > ? ORDER BY criado_em`,
      )
      .all(guildId, usuarioId, corte) as { criado_em: number }[];
    if (falhas.length < this.limite.maximo) return 0;
    const primeira = falhas[falhas.length - this.limite.maximo]?.criado_em ?? this.agora();
    return Math.max(0, primeira + this.limite.janelaMs - this.agora());
  }

  /** Registra uma tentativa errada e devolve quantas restam na janela. */
  falhou(guildId: string, usuarioId: string): number {
    this.db
      .prepare(`INSERT INTO tentativas_acesso (guild_id, usuario_id, criado_em) VALUES (?, ?, ?)`)
      .run(guildId, usuarioId, this.agora());
    const corte = this.agora() - this.limite.janelaMs;
    const n = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM tentativas_acesso
           WHERE guild_id = ? AND usuario_id = ? AND criado_em > ?`,
        )
        .get(guildId, usuarioId, corte) as { n: number }
    ).n;
    return Math.max(0, this.limite.maximo - n);
  }

  /** Login certo zera as tentativas erradas do usuário. */
  acertou(guildId: string, usuarioId: string): void {
    this.db
      .prepare(`DELETE FROM tentativas_acesso WHERE guild_id = ? AND usuario_id = ?`)
      .run(guildId, usuarioId);
  }

  limpar(): void {
    this.db
      .prepare(`DELETE FROM tentativas_acesso WHERE criado_em <= ?`)
      .run(this.agora() - this.limite.janelaMs);
  }
}

export interface Assumido {
  aba: string;
  ate: number;
}

/** Personagem que o mestre assumiu por um tempo, para testar e perguntar como ele. */
export class Assumidos {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  assumir(guildId: string, mestreId: string, aba: string, duracaoMs: number): Assumido {
    const ate = this.agora() + duracaoMs;
    this.db
      .prepare(
        `INSERT INTO personagens_assumidos (guild_id, mestre_id, aba, ate) VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, mestre_id) DO UPDATE SET aba = excluded.aba, ate = excluded.ate`,
      )
      .run(guildId, mestreId, aba, ate);
    return { aba, ate };
  }

  /** Devolve o personagem que estava assumido, se havia. */
  soltar(guildId: string, mestreId: string): Assumido | undefined {
    const atual = this.atual(guildId, mestreId);
    this.db
      .prepare(`DELETE FROM personagens_assumidos WHERE guild_id = ? AND mestre_id = ?`)
      .run(guildId, mestreId);
    return atual;
  }

  /** Personagem assumido e ainda dentro do prazo. */
  atual(guildId: string, mestreId: string): Assumido | undefined {
    const l = this.db
      .prepare(
        `SELECT aba, ate FROM personagens_assumidos WHERE guild_id = ? AND mestre_id = ? AND ate > ?`,
      )
      .get(guildId, mestreId, this.agora()) as Assumido | undefined;
    return l ? { aba: l.aba, ate: l.ate } : undefined;
  }

  limpar(): void {
    this.db.prepare(`DELETE FROM personagens_assumidos WHERE ate <= ?`).run(this.agora());
  }
}
