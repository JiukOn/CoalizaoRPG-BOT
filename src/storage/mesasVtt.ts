import type { Pareamento } from '@coalizao/compartilhado/ligacao.ts';
import { chaveBusca } from '../core/text.ts';
import { transacao, type Banco } from './banco.ts';

export interface MesaVtt extends Pareamento {
  guildId: string;
  canalId: string;
  criadoPor: string;
}

export interface RolagemVtt {
  quem: string;
  texto: string;
  criadoEm: number;
}

export interface ContaNaMesa {
  usuarioId: string;
  personagem: string;
}

const CONTA_VALE_MS = 24 * 60 * 60_000;

interface Linha {
  id: string;
  guild_id: string;
  nome: string;
  canal_id: string;
  webhook_id: string;
  webhook_token: string;
  mensagem_id: string;
  chave: string;
  criado_por: string;
}

const paraMesa = (l: Linha): MesaVtt => ({
  mesa: l.id,
  guildId: l.guild_id,
  nome: l.nome,
  canalId: l.canal_id,
  webhookId: l.webhook_id,
  webhookToken: l.webhook_token,
  mensagemId: l.mensagem_id,
  chave: l.chave,
  criadoPor: l.criado_por,
});

export class MesasVtt {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  todas(): MesaVtt[] {
    const linhas = this.db.prepare('SELECT * FROM mesas_vtt ORDER BY nome').all();
    return (linhas as unknown as Linha[]).map(paraMesa);
  }

  doServidor(guildId: string): MesaVtt[] {
    return this.todas().filter((m) => m.guildId === guildId);
  }

  buscar(guildId: string, nome: string): MesaVtt | undefined {
    const linha = this.db
      .prepare('SELECT * FROM mesas_vtt WHERE guild_id = ? AND chave_nome = ?')
      .get(guildId, chaveBusca(nome)) as Linha | undefined;
    return linha && paraMesa(linha);
  }

  guardar(m: MesaVtt): void {
    transacao(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO mesas_vtt (id, guild_id, nome, chave_nome, canal_id, webhook_id, webhook_token,
             mensagem_id, chave, criado_por, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, canal_id = excluded.canal_id,
             webhook_id = excluded.webhook_id, webhook_token = excluded.webhook_token,
             mensagem_id = excluded.mensagem_id, chave = excluded.chave,
             criado_por = excluded.criado_por`,
        )
        .run(
          m.mesa,
          m.guildId,
          m.nome,
          chaveBusca(m.nome),
          m.canalId,
          m.webhookId,
          m.webhookToken,
          m.mensagemId,
          m.chave,
          m.criadoPor,
          this.agora(),
        );
    });
  }

  remover(mesa: string): void {
    this.db.prepare('DELETE FROM mesas_vtt WHERE id = ?').run(mesa);
  }

  painel(mesa: string): { id: string; vez: string } | null {
    const linha = this.db
      .prepare('SELECT painel_id AS id, painel_vez AS vez FROM mesas_vtt WHERE id = ?')
      .get(mesa) as { id: string | null; vez: string | null } | undefined;
    return linha?.id ? { id: linha.id, vez: linha.vez ?? '' } : null;
  }

  lembrarPainel(mesa: string, painel: { id: string; vez: string } | null): void {
    this.db
      .prepare('UPDATE mesas_vtt SET painel_id = ?, painel_vez = ? WHERE id = ?')
      .run(painel?.id ?? null, painel?.vez ?? null, mesa);
  }

  registrarRolagem(mesa: string, quem: string, texto: string): void {
    this.db
      .prepare('INSERT INTO rolagens_vtt (mesa_id, quem, texto, criado_em) VALUES (?, ?, ?, ?)')
      .run(mesa, quem, texto, this.agora());
  }

  ultimasRolagens(mesa: string, limite: number): RolagemVtt[] {
    const linhas = this.db
      .prepare(
        `SELECT quem, texto, criado_em AS criadoEm FROM rolagens_vtt
         WHERE mesa_id = ? ORDER BY id DESC LIMIT ?`,
      )
      .all(mesa, limite);
    return linhas as unknown as RolagemVtt[];
  }

  registrarEntrada(mesa: string, usuarioId: string, personagem: string, conta: string): void {
    this.db
      .prepare(
        'INSERT INTO entradas_vtt (mesa_id, usuario_id, personagem, conta, criado_em) VALUES (?, ?, ?, ?, ?)',
      )
      .run(mesa, usuarioId, personagem, conta, this.agora());
  }

  quemEntrou(mesa: string, conta: string): ContaNaMesa | undefined {
    const linha = this.db
      .prepare(
        `SELECT usuario_id AS usuarioId, personagem FROM entradas_vtt
         WHERE mesa_id = ? AND conta = ? AND criado_em > ?`,
      )
      .get(mesa, conta, this.agora() - CONTA_VALE_MS);
    return linha as ContaNaMesa | undefined;
  }

  limpar(idadeMs: number): void {
    const corte = this.agora() - idadeMs;
    this.db.prepare('DELETE FROM rolagens_vtt WHERE criado_em < ?').run(corte);
    this.db.prepare('DELETE FROM entradas_vtt WHERE criado_em < ?').run(corte);
  }
}
