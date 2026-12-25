import type { Banco } from './banco.ts';

export interface ConfigServidor {
  guildId: string;
  planilhaId: string | null;
  cargoJogador: string | null;
  cargoMestre: string | null;
  canalOraculo: string | null;
  canalAvisos: string | null;
  provedorIa: string | null;
  modeloIa: string | null;
  atualizadoEm: number;
}

export type AlteracaoServidor = Partial<Omit<ConfigServidor, 'guildId' | 'atualizadoEm'>>;

const COLUNAS = {
  planilhaId: 'planilha_id',
  cargoJogador: 'cargo_jogador',
  cargoMestre: 'cargo_mestre',
  canalOraculo: 'canal_oraculo',
  canalAvisos: 'canal_avisos',
  provedorIa: 'provedor_ia',
  modeloIa: 'modelo_ia',
} as const satisfies Record<keyof AlteracaoServidor, string>;

interface Linha {
  guild_id: string;
  planilha_id: string | null;
  cargo_jogador: string | null;
  cargo_mestre: string | null;
  canal_oraculo: string | null;
  canal_avisos: string | null;
  provedor_ia: string | null;
  modelo_ia: string | null;
  atualizado_em: number;
}

/** Configuração de cada servidor do Discord (planilha, cargos, IA). */
export class Servidores {
  private readonly db: Banco;
  private readonly agora: () => number;

  constructor(db: Banco, agora: () => number = Date.now) {
    this.db = db;
    this.agora = agora;
  }

  obter(guildId: string): ConfigServidor | undefined {
    const l = this.db.prepare('SELECT * FROM servidores WHERE guild_id = ?').get(guildId) as
      Linha | undefined;
    if (!l) return undefined;
    return {
      guildId: l.guild_id,
      planilhaId: l.planilha_id,
      cargoJogador: l.cargo_jogador,
      cargoMestre: l.cargo_mestre,
      canalOraculo: l.canal_oraculo,
      canalAvisos: l.canal_avisos,
      provedorIa: l.provedor_ia,
      modeloIa: l.modelo_ia,
      atualizadoEm: l.atualizado_em,
    };
  }

  /** Algum servidor além de `guildId` já usa esta planilha. */
  planilhaEmUsoPorOutro(planilhaId: string, guildId: string): boolean {
    return (
      this.db
        .prepare('SELECT 1 FROM servidores WHERE planilha_id = ? AND guild_id <> ? LIMIT 1')
        .get(planilhaId, guildId) !== undefined
    );
  }

  /** Altera só os campos informados; `null` limpa o campo. */
  alterar(guildId: string, alteracao: AlteracaoServidor): ConfigServidor {
    const campos = (Object.keys(alteracao) as (keyof AlteracaoServidor)[]).filter(
      (k) => k in COLUNAS && alteracao[k] !== undefined,
    );
    const agora = this.agora();
    this.db
      .prepare(
        'INSERT INTO servidores (guild_id, atualizado_em) VALUES (?, ?) ON CONFLICT DO NOTHING',
      )
      .run(guildId, agora);
    if (campos.length > 0) {
      const sets = campos.map((k) => `${COLUNAS[k]} = ?`).join(', ');
      this.db
        .prepare(`UPDATE servidores SET ${sets}, atualizado_em = ? WHERE guild_id = ?`)
        .run(...campos.map((k) => alteracao[k] ?? null), agora, guildId);
    }
    const config = this.obter(guildId);
    if (!config) throw new Error('configuração sumiu durante a operação');
    return config;
  }

  /** Apaga tudo do servidor (quando o bot sai dele). */
  esquecer(guildId: string): void {
    for (const tabela of [
      'servidores',
      'vinculos',
      'iniciativas',
      'memoria_oraculo',
      'segredos',
      'codigos_acesso',
      'tentativas_acesso',
      'personagens_assumidos',
      'testes_pedidos',
      'auditoria',
    ]) {
      this.db.prepare(`DELETE FROM ${tabela} WHERE guild_id = ?`).run(guildId);
    }
  }
}
