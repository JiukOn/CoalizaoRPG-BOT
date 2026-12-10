import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Banco } from '../storage/banco.ts';
import type { Credenciais } from './provedores/tipos.ts';

const VERSAO = 1;

/** Lê a chave mestra (32 bytes em base64 ou 64 caracteres hexadecimais). */
export function lerChaveMestra(texto: string): Buffer {
  const t = texto.trim();
  const buf = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, 'hex') : Buffer.from(t, 'base64');
  if (buf.length !== 32) {
    throw new Error('ORACULO_CHAVE_MESTRA deve ter 32 bytes (base64 ou 64 caracteres hex)');
  }
  return buf;
}

/** AES-256-GCM. O dono e o nome entram como dados autenticados: um segredo não serve em outro lugar. */
export function cifrar(mestra: Buffer, contexto: string, texto: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', mestra, iv);
  c.setAAD(Buffer.from(contexto));
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from([VERSAO]), iv, c.getAuthTag(), dados]);
}

export function decifrar(mestra: Buffer, contexto: string, pacote: Uint8Array): string {
  const b = Buffer.from(pacote);
  if (b[0] !== VERSAO) throw new Error('formato de segredo desconhecido');
  const d = createDecipheriv('aes-256-gcm', mestra, b.subarray(1, 13));
  d.setAAD(Buffer.from(contexto));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]).toString('utf8');
}

export interface ResumoSegredo {
  /** Últimos 4 caracteres da chave, para a pessoa reconhecer qual está configurada. */
  final: string;
  atualizadoEm: number;
}

/** Chave do modelo antigo, em que cada servidor tinha as suas (tabela `segredos`). */
export interface SegredoLegado {
  guildId: string;
  nome: string;
  /** null quando não decifra (chave mestra trocada): a linha só é descartada. */
  cred: Credenciais | null;
  /** Quem cadastrou: vira o dono da chave no modelo novo. */
  atualizadoPor: string;
}

/** Contexto autenticado de um segredo pessoal: a chave de uma pessoa não serve para outra. */
function contextoUsuario(usuarioId: string, nome: string): string {
  return `usuario|${usuarioId}|${nome}`;
}

/**
 * Guarda as credenciais de IA de cada pessoa, cifradas, na tabela `segredos_usuario`.
 * O banco nunca vê a chave em claro, e uma pessoa nunca lê a chave de outra.
 */
export class Cofre {
  private readonly db: Banco;
  private readonly mestra: Buffer;
  private readonly agora: () => number;

  constructor(db: Banco, mestra: Buffer, agora: () => number = Date.now) {
    this.db = db;
    this.mestra = mestra;
    this.agora = agora;
  }

  guardar(usuarioId: string, nome: string, cred: Credenciais): void {
    const pacote = cifrar(this.mestra, contextoUsuario(usuarioId, nome), JSON.stringify(cred));
    this.db
      .prepare(
        `INSERT INTO segredos_usuario (usuario_id, nome, cifrado, final, atualizado_em)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (usuario_id, nome) DO UPDATE SET cifrado = excluded.cifrado,
           final = excluded.final, atualizado_em = excluded.atualizado_em`,
      )
      .run(usuarioId, nome, pacote, cred.chave.slice(-4), this.agora());
  }

  ler(usuarioId: string, nome: string): Credenciais | null {
    const linha = this.db
      .prepare('SELECT cifrado FROM segredos_usuario WHERE usuario_id = ? AND nome = ?')
      .get(usuarioId, nome) as { cifrado: Uint8Array } | undefined;
    if (!linha) return null;
    return JSON.parse(
      decifrar(this.mestra, contextoUsuario(usuarioId, nome), linha.cifrado),
    ) as Credenciais;
  }

  resumo(usuarioId: string, nome: string): ResumoSegredo | null {
    const l = this.db
      .prepare(
        'SELECT final, atualizado_em FROM segredos_usuario WHERE usuario_id = ? AND nome = ?',
      )
      .get(usuarioId, nome) as { final: string; atualizado_em: number } | undefined;
    return l ? { final: l.final, atualizadoEm: l.atualizado_em } : null;
  }

  apagar(usuarioId: string, nome: string): boolean {
    const r = this.db
      .prepare('DELETE FROM segredos_usuario WHERE usuario_id = ? AND nome = ?')
      .run(usuarioId, nome);
    return Number(r.changes) > 0;
  }

  /** Chaves que ainda estão no modelo antigo (por servidor), para a conversão. */
  legados(): SegredoLegado[] {
    const linhas = this.db
      .prepare('SELECT guild_id, nome, cifrado, atualizado_por FROM segredos')
      .all() as { guild_id: string; nome: string; cifrado: Uint8Array; atualizado_por: string }[];
    return linhas.map((l) => {
      let cred: Credenciais | null;
      try {
        cred = JSON.parse(
          decifrar(this.mestra, `${l.guild_id}|${l.nome}`, l.cifrado),
        ) as Credenciais;
      } catch {
        cred = null;
      }
      return { guildId: l.guild_id, nome: l.nome, cred, atualizadoPor: l.atualizado_por };
    });
  }

  apagarLegado(guildId: string, nome: string): void {
    this.db.prepare('DELETE FROM segredos WHERE guild_id = ? AND nome = ?').run(guildId, nome);
  }
}
