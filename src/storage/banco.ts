import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Migrações em ordem. Cada uma roda uma única vez, dentro de uma transação, e o número
 * da última aplicada fica em `PRAGMA user_version`. Nunca edite uma migração já publicada:
 * acrescente uma nova no fim.
 */
export const MIGRACOES: readonly string[] = [
  `
  CREATE TABLE servidores (
    guild_id        TEXT PRIMARY KEY,
    planilha_id     TEXT,
    cargo_jogador   TEXT,
    cargo_mestre    TEXT,
    canal_oraculo   TEXT,
    provedor_ia     TEXT,
    modelo_ia       TEXT,
    atualizado_em   INTEGER NOT NULL
  ) STRICT;

  -- Um usuário pode ter vários personagens; uma aba só pode ser de um usuário por servidor.
  CREATE TABLE vinculos (
    guild_id      TEXT NOT NULL,
    usuario_id    TEXT NOT NULL,
    aba           TEXT NOT NULL,
    chave_aba     TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('pendente', 'aprovado')),
    ativo         INTEGER NOT NULL DEFAULT 0 CHECK (ativo IN (0, 1)),
    pedido_em     INTEGER NOT NULL,
    aprovado_por  TEXT,
    aprovado_em   INTEGER,
    PRIMARY KEY (guild_id, usuario_id, chave_aba)
  ) STRICT;
  CREATE UNIQUE INDEX vinculos_aba_unica
    ON vinculos (guild_id, chave_aba) WHERE status = 'aprovado';
  CREATE UNIQUE INDEX vinculos_um_ativo
    ON vinculos (guild_id, usuario_id) WHERE ativo = 1;

  CREATE TABLE iniciativas (
    guild_id       TEXT NOT NULL,
    canal_id       TEXT NOT NULL,
    dados          TEXT NOT NULL,
    turno          INTEGER NOT NULL DEFAULT 0,
    atualizado_em  INTEGER NOT NULL,
    PRIMARY KEY (guild_id, canal_id)
  ) STRICT;

  CREATE TABLE memoria_oraculo (
    id          INTEGER PRIMARY KEY,
    guild_id    TEXT NOT NULL,
    usuario_id  TEXT NOT NULL,
    papel       TEXT NOT NULL CHECK (papel IN ('usuario', 'oraculo')),
    texto       TEXT NOT NULL,
    criado_em   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX memoria_oraculo_usuario ON memoria_oraculo (guild_id, usuario_id, criado_em);

  -- Chaves de IA, sempre cifradas pela camada de cima; o banco nunca vê a chave em claro.
  CREATE TABLE segredos (
    guild_id       TEXT NOT NULL,
    nome           TEXT NOT NULL,
    cifrado        BLOB NOT NULL,
    final          TEXT NOT NULL,
    atualizado_por TEXT NOT NULL,
    atualizado_em  INTEGER NOT NULL,
    PRIMARY KEY (guild_id, nome)
  ) STRICT;

  CREATE TABLE auditoria (
    id          INTEGER PRIMARY KEY,
    guild_id    TEXT NOT NULL,
    usuario_id  TEXT NOT NULL,
    acao        TEXT NOT NULL,
    alvo        TEXT,
    detalhes    TEXT,
    criado_em   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX auditoria_servidor ON auditoria (guild_id, criado_em);
  `,
  // 2: login por código. Uma ficha pode ter até 2 contas (limite controlado em Vinculos).
  `
  DROP INDEX vinculos_aba_unica;

  -- Código de acesso de cada ficha. Só o hash (scrypt com sal) é guardado, nunca o código.
  CREATE TABLE codigos_acesso (
    guild_id    TEXT NOT NULL,
    chave_aba   TEXT NOT NULL,
    aba         TEXT NOT NULL,
    sal         BLOB NOT NULL,
    hash        BLOB NOT NULL,
    criado_por  TEXT NOT NULL,
    criado_em   INTEGER NOT NULL,
    PRIMARY KEY (guild_id, chave_aba)
  ) STRICT;

  -- Tentativas erradas de login, para bloquear quem fica chutando códigos.
  CREATE TABLE tentativas_acesso (
    id          INTEGER PRIMARY KEY,
    guild_id    TEXT NOT NULL,
    usuario_id  TEXT NOT NULL,
    criado_em   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX tentativas_acesso_usuario ON tentativas_acesso (guild_id, usuario_id, criado_em);

  -- Personagem que o mestre assumiu temporariamente.
  CREATE TABLE personagens_assumidos (
    guild_id   TEXT NOT NULL,
    mestre_id  TEXT NOT NULL,
    aba        TEXT NOT NULL,
    ate        INTEGER NOT NULL,
    PRIMARY KEY (guild_id, mestre_id)
  ) STRICT;
  `,
  // 3: senha escolhida (além do código) e trava de login por personagem.
  `
  ALTER TABLE codigos_acesso ADD COLUMN tipo TEXT NOT NULL DEFAULT 'codigo'
    CHECK (tipo IN ('codigo', 'senha'));
  ALTER TABLE tentativas_acesso ADD COLUMN chave_aba TEXT;
  -- Login certo "perdoa" as falhas da conta, mas elas seguem contando para a trava da ficha.
  ALTER TABLE tentativas_acesso ADD COLUMN perdoada INTEGER NOT NULL DEFAULT 0
    CHECK (perdoada IN (0, 1));
  CREATE INDEX tentativas_acesso_aba ON tentativas_acesso (guild_id, chave_aba, criado_em);
  `,
  // 4: chaves de IA de cada pessoa, não mais do servidor. Valem em todo servidor do bot.
  // As chaves antigas de `segredos` são convertidas pelo código (precisam da chave mestra).
  `
  CREATE TABLE segredos_usuario (
    usuario_id     TEXT NOT NULL,
    nome           TEXT NOT NULL,
    cifrado        BLOB NOT NULL,
    final          TEXT NOT NULL,
    atualizado_em  INTEGER NOT NULL,
    PRIMARY KEY (usuario_id, nome)
  ) STRICT;

  -- Provedor que cada pessoa quer tentar primeiro; sem linha = ordem automática.
  CREATE TABLE preferencias_ia (
    usuario_id     TEXT PRIMARY KEY,
    provedor       TEXT NOT NULL,
    atualizado_em  INTEGER NOT NULL
  ) STRICT;
  `,
  `
  ALTER TABLE servidores ADD COLUMN canal_avisos TEXT;

  CREATE TABLE testes_pedidos (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    atributo     TEXT NOT NULL,
    dificuldade  INTEGER NOT NULL,
    modo         TEXT NOT NULL,
    motivo       TEXT,
    alvo_id      TEXT,
    criado_em    INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE testes_rolados (
    teste_id    INTEGER NOT NULL REFERENCES testes_pedidos (id) ON DELETE CASCADE,
    usuario_id  TEXT NOT NULL,
    PRIMARY KEY (teste_id, usuario_id)
  ) STRICT;
  `,
  `
  ALTER TABLE iniciativas ADD COLUMN rodada INTEGER NOT NULL DEFAULT 1;
  `,
  `
  CREATE TABLE mesas_vtt (
    id             TEXT PRIMARY KEY,
    guild_id       TEXT NOT NULL,
    nome           TEXT NOT NULL,
    chave_nome     TEXT NOT NULL,
    canal_id       TEXT NOT NULL,
    webhook_id     TEXT NOT NULL,
    webhook_token  TEXT NOT NULL,
    mensagem_id    TEXT NOT NULL,
    chave          TEXT NOT NULL,
    criado_por     TEXT NOT NULL,
    criado_em      INTEGER NOT NULL,
    UNIQUE (guild_id, chave_nome)
  ) STRICT;

  CREATE TABLE rolagens_vtt (
    id         INTEGER PRIMARY KEY,
    mesa_id    TEXT NOT NULL REFERENCES mesas_vtt (id) ON DELETE CASCADE,
    quem       TEXT NOT NULL,
    texto      TEXT NOT NULL,
    criado_em  INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX rolagens_vtt_mesa ON rolagens_vtt (mesa_id, criado_em);

  CREATE TABLE entradas_vtt (
    id          INTEGER PRIMARY KEY,
    mesa_id     TEXT NOT NULL REFERENCES mesas_vtt (id) ON DELETE CASCADE,
    usuario_id  TEXT NOT NULL,
    personagem  TEXT NOT NULL,
    criado_em   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX entradas_vtt_mesa ON entradas_vtt (mesa_id, criado_em);
  `,
  `
  CREATE TABLE fichas_vtt (
    mesa_id    TEXT NOT NULL REFERENCES mesas_vtt (id) ON DELETE CASCADE,
    heroi      TEXT NOT NULL,
    nome       TEXT NOT NULL,
    aba        TEXT NOT NULL,
    memoria    TEXT NOT NULL,
    criado_em  INTEGER NOT NULL,
    PRIMARY KEY (mesa_id, heroi),
    UNIQUE (mesa_id, aba)
  ) STRICT;
  `,
  `
  ALTER TABLE entradas_vtt ADD COLUMN conta TEXT;
  CREATE INDEX entradas_vtt_conta ON entradas_vtt (conta);
  `,
  `
  CREATE TABLE sessoes_vtt (
    id INTEGER PRIMARY KEY,
    mesa_id TEXT NOT NULL REFERENCES mesas_vtt (id) ON DELETE CASCADE,
    aberta_em INTEGER NOT NULL,
    vista_em INTEGER NOT NULL,
    fechada INTEGER NOT NULL DEFAULT 0,
    jogadores TEXT NOT NULL DEFAULT '[]',
    aviso_id TEXT,
    historia_id TEXT,
    texto TEXT,
    aprovado_por TEXT,
    aprovado_em INTEGER
  ) STRICT;
  CREATE INDEX sessoes_vtt_mesa ON sessoes_vtt (mesa_id);
  CREATE TABLE acontecimentos_vtt (
    id INTEGER PRIMARY KEY,
    sessao_id INTEGER NOT NULL REFERENCES sessoes_vtt (id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    criado_em INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX acontecimentos_vtt_sessao ON acontecimentos_vtt (sessao_id);
  `,
  `
  ALTER TABLE mesas_vtt ADD COLUMN painel_id TEXT;
  ALTER TABLE mesas_vtt ADD COLUMN painel_vez TEXT;
  `,
];

export type Banco = DatabaseSync;

function versao(db: DatabaseSync): number {
  const linha = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  return linha?.user_version ?? 0;
}

/**
 * Roda `fn` numa transação e desfaz tudo se lançar erro.
 * Pode ser aninhada: dentro de outra transação vira um SAVEPOINT.
 */
export function transacao<T>(db: DatabaseSync, fn: () => T): T {
  if (db.isTransaction) {
    db.exec('SAVEPOINT aninhada');
    try {
      const r = fn();
      db.exec('RELEASE aninhada');
      return r;
    } catch (e) {
      db.exec('ROLLBACK TO aninhada');
      db.exec('RELEASE aninhada');
      throw e;
    }
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function migrar(db: DatabaseSync, migracoes: readonly string[] = MIGRACOES): number {
  const atual = versao(db);
  if (atual > migracoes.length) {
    throw new Error(
      `O banco está na versão ${atual}, mais nova que este código (${migracoes.length}).`,
    );
  }
  for (let i = atual; i < migracoes.length; i++) {
    const sql = migracoes[i] ?? '';
    transacao(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
  return migracoes.length;
}

/** Abre (ou cria) o banco, aplica as migrações e liga as opções de segurança e desempenho. */
export function abrirBanco(caminho: string): Banco {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  migrar(db);
  return db;
}
