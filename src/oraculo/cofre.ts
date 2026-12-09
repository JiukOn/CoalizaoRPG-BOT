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

/** AES-256-GCM. O servidor e o nome entram como dados autenticados: um segredo não serve em outro lugar. */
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
  /** Últimos 4 caracteres da chave, para o admin reconhecer qual está configurada. */
  final: string;
  atualizadoPor: string;
  atualizadoEm: number;
}

/** Guarda credenciais de IA cifradas na tabela `segredos`. O banco nunca vê a chave em claro. */
export class Cofre {
  private readonly db: Banco;
  private readonly mestra: Buffer;
  private readonly agora: () => number;

  constructor(db: Banco, mestra: Buffer, agora: () => number = Date.now) {
    this.db = db;
    this.mestra = mestra;
    this.agora = agora;
  }

  guardar(guildId: string, nome: string, cred: Credenciais, usuarioId: string): void {
    const pacote = cifrar(this.mestra, `${guildId}|${nome}`, JSON.stringify(cred));
    this.db
      .prepare(
        `INSERT INTO segredos (guild_id, nome, cifrado, final, atualizado_por, atualizado_em)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, nome) DO UPDATE SET cifrado = excluded.cifrado,
           final = excluded.final, atualizado_por = excluded.atualizado_por,
           atualizado_em = excluded.atualizado_em`,
      )
      .run(guildId, nome, pacote, cred.chave.slice(-4), usuarioId, this.agora());
  }

  ler(guildId: string, nome: string): Credenciais | null {
    const linha = this.db
      .prepare('SELECT cifrado FROM segredos WHERE guild_id = ? AND nome = ?')
      .get(guildId, nome) as { cifrado: Uint8Array } | undefined;
    if (!linha) return null;
    return JSON.parse(decifrar(this.mestra, `${guildId}|${nome}`, linha.cifrado)) as Credenciais;
  }

  resumo(guildId: string, nome: string): ResumoSegredo | null {
    const l = this.db
      .prepare(
        'SELECT final, atualizado_por, atualizado_em FROM segredos WHERE guild_id = ? AND nome = ?',
      )
      .get(guildId, nome) as
      { final: string; atualizado_por: string; atualizado_em: number } | undefined;
    return l
      ? { final: l.final, atualizadoPor: l.atualizado_por, atualizadoEm: l.atualizado_em }
      : null;
  }

  apagar(guildId: string, nome: string): boolean {
    const r = this.db
      .prepare('DELETE FROM segredos WHERE guild_id = ? AND nome = ?')
      .run(guildId, nome);
    return Number(r.changes) > 0;
  }
}
