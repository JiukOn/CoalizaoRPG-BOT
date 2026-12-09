import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { chaveBusca } from '../core/text.ts';
import type { Banco } from './banco.ts';

/** Sem letras e números fáceis de confundir (0/O, 1/I/L). */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TAMANHO = 12;

/** Código aleatório em três grupos de quatro, como "ABCD EFGH JKLM" (~59 bits). */
export function gerarCodigo(): string {
  let s = '';
  for (let i = 0; i < TAMANHO; i++) s += ALFABETO.charAt(randomInt(ALFABETO.length));
  return s.replace(/(.{4})(?=.)/g, '$1 ');
}

/** Aceita o código com ou sem hífens, espaços ou minúsculas. */
export function normalizarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Código gerado pelo bot (aceita digitação solta) ou senha escolhida (exata). */
export type TipoCredencial = 'codigo' | 'senha';

export const SENHA_MIN = 6;
export const SENHA_MAX = 64;

/** Senhas e bases de senha fáceis demais de adivinhar. */
const BASES_FRACAS = new Set([
  'senha',
  'password',
  'pass',
  'abc',
  'abcd',
  'abcdef',
  'qwe',
  'qwer',
  'qwerty',
  'asdf',
  'admin',
  'teste',
  'test',
  'coalizao',
  'mestre',
  'rpg',
  'aaa',
  'mudar',
  'senhanova',
]);

/**
 * Confere as regras da senha escolhida. Devolve o problema (para mostrar ao usuário) ou null.
 * Regras: 6 a 64 caracteres, com letra, número e caractere especial; sem espaços nas pontas;
 * não pode conter o nome do personagem nem ser uma senha óbvia.
 */
export function problemaDaSenha(senha: string, aba: string): string | null {
  if (senha.length < SENHA_MIN || senha.length > SENHA_MAX) {
    return `A senha precisa ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.`;
  }
  if (senha !== senha.trim()) return 'A senha não pode começar nem terminar com espaço.';
  if (!/\p{L}/u.test(senha) || !/\p{N}/u.test(senha) || !/[^\p{L}\p{N}\s]/u.test(senha)) {
    return 'A senha precisa ter pelo menos uma letra, um número e um caractere especial (como ! @ # $ %).';
  }
  const simples = chaveBusca(senha).replace(/[^a-z0-9]/g, '');
  const nome = chaveBusca(aba).replace(/[^a-z0-9]/g, '');
  if (nome.length >= 3 && simples.includes(nome)) {
    return 'A senha não pode conter o nome do personagem.';
  }
  const letras = simples.replace(/[0-9]/g, '');
  const numeros = simples.replace(/[^0-9]/g, '');
  const sequencia = '01234567890'.includes(numeros) || /^(\d)\1*$/.test(numeros);
  if (/^(.)\1+$/.test(senha) || (BASES_FRACAS.has(letras) && (sequencia || senha.length < 10))) {
    return 'Essa senha é fácil demais de adivinhar. Escolha outra.';
  }
  return null;
}

function resumo(tipo: TipoCredencial, valor: string, sal: Buffer): Buffer {
  return scryptSync(tipo === 'codigo' ? normalizarCodigo(valor) : valor.trim(), sal, 32);
}

export interface LimiteTentativas {
  /** Erros por conta antes de bloquear a conta. */
  maximo: number;
  janelaMs: number;
  /** Erros num mesmo personagem (de qualquer conta) antes de travar o login dele. */
  maximoPorFicha: number;
  janelaFichaMs: number;
}

export const LIMITE_TENTATIVAS: LimiteTentativas = {
  maximo: 5,
  janelaMs: 15 * 60_000,
  maximoPorFicha: 20,
  janelaFichaMs: 60 * 60_000,
};

/**
 * Credenciais das fichas (o "login" do personagem) e o controle de tentativas erradas.
 * A credencial é um código gerado pelo bot ou uma senha escolhida; em ambos os casos só o
 * resumo scrypt com sal é guardado.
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

  private guardar(
    guildId: string,
    aba: string,
    tipo: TipoCredencial,
    valor: string,
    autorId: string,
  ): void {
    const sal = randomBytes(16);
    this.db
      .prepare(
        `INSERT INTO codigos_acesso (guild_id, chave_aba, aba, sal, hash, criado_por, criado_em, tipo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, chave_aba) DO UPDATE SET
           aba = excluded.aba, sal = excluded.sal, hash = excluded.hash, tipo = excluded.tipo,
           criado_por = excluded.criado_por, criado_em = excluded.criado_em`,
      )
      .run(
        guildId,
        chaveBusca(aba),
        aba,
        sal,
        resumo(tipo, valor, sal),
        autorId,
        this.agora(),
        tipo,
      );
  }

  /** Gera um código aleatório novo para a ficha. A credencial anterior deixa de valer. */
  gerar(guildId: string, aba: string, mestreId: string): string {
    const codigo = gerarCodigo();
    this.guardar(guildId, aba, 'codigo', codigo, mestreId);
    return codigo;
  }

  /** Define uma senha escolhida. Lança erro com a explicação se ela não cumprir as regras. */
  definirSenha(guildId: string, aba: string, senha: string, autorId: string): void {
    const problema = problemaDaSenha(senha, aba);
    if (problema) throw new ErroSenha(problema);
    this.guardar(guildId, aba, 'senha', senha, autorId);
  }

  /** Apaga a credencial da ficha (ninguém mais entra até gerar outra). */
  revogar(guildId: string, aba: string): boolean {
    const r = this.db
      .prepare(`DELETE FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
      .run(guildId, chaveBusca(aba));
    return Number(r.changes) > 0;
  }

  /** Tipo da credencial atual, ou undefined se a ficha não tem. */
  tipo(guildId: string, aba: string): TipoCredencial | undefined {
    const l = this.db
      .prepare(`SELECT tipo FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
      .get(guildId, chaveBusca(aba)) as { tipo: TipoCredencial } | undefined;
    return l?.tipo;
  }

  tem(guildId: string, aba: string): boolean {
    return this.tipo(guildId, aba) !== undefined;
  }

  /** Confere o código ou a senha em tempo constante. */
  conferir(guildId: string, aba: string, valor: string): boolean {
    const l = this.db
      .prepare(`SELECT sal, hash, tipo FROM codigos_acesso WHERE guild_id = ? AND chave_aba = ?`)
      .get(guildId, chaveBusca(aba)) as
      { sal: Uint8Array; hash: Uint8Array; tipo: TipoCredencial } | undefined;
    // Sem credencial cadastrada, calcula mesmo assim para não revelar pelo tempo de resposta.
    const sal = l ? Buffer.from(l.sal) : randomBytes(16);
    const calculado = resumo(l?.tipo ?? 'senha', valor, sal);
    return l !== undefined && timingSafeEqual(calculado, Buffer.from(l.hash));
  }

  private restante(falhas: { criado_em: number }[], maximo: number, janela: number): number {
    if (falhas.length < maximo) return 0;
    const primeira = falhas[falhas.length - maximo]?.criado_em ?? this.agora();
    return Math.max(0, primeira + janela - this.agora());
  }

  /** Quanto falta (ms) para a conta poder tentar de novo; 0 se pode agora. */
  bloqueio(guildId: string, usuarioId: string): number {
    const falhas = this.db
      .prepare(
        `SELECT criado_em FROM tentativas_acesso
         WHERE guild_id = ? AND usuario_id = ? AND perdoada = 0 AND criado_em > ?
         ORDER BY criado_em`,
      )
      .all(guildId, usuarioId, this.agora() - this.limite.janelaMs) as { criado_em: number }[];
    return this.restante(falhas, this.limite.maximo, this.limite.janelaMs);
  }

  /** Quanto falta (ms) para destravar o login do personagem; 0 se está liberado. */
  bloqueioDaFicha(guildId: string, aba: string): number {
    const falhas = this.db
      .prepare(
        `SELECT criado_em FROM tentativas_acesso
         WHERE guild_id = ? AND chave_aba = ? AND criado_em > ? ORDER BY criado_em`,
      )
      .all(guildId, chaveBusca(aba), this.agora() - this.limite.janelaFichaMs) as {
      criado_em: number;
    }[];
    return this.restante(falhas, this.limite.maximoPorFicha, this.limite.janelaFichaMs);
  }

  /** Registra uma tentativa errada e devolve quantas restam para a conta na janela. */
  falhou(guildId: string, usuarioId: string, aba?: string | null): number {
    this.db
      .prepare(
        `INSERT INTO tentativas_acesso (guild_id, usuario_id, chave_aba, criado_em) VALUES (?, ?, ?, ?)`,
      )
      .run(guildId, usuarioId, aba ? chaveBusca(aba) : null, this.agora());
    const n = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM tentativas_acesso
           WHERE guild_id = ? AND usuario_id = ? AND perdoada = 0 AND criado_em > ?`,
        )
        .get(guildId, usuarioId, this.agora() - this.limite.janelaMs) as { n: number }
    ).n;
    return Math.max(0, this.limite.maximo - n);
  }

  /**
   * Login certo libera a conta. As falhas continuam contando para a trava do personagem,
   * para ninguém zerar essa trava entrando no próprio personagem entre uma tentativa e outra.
   */
  acertou(guildId: string, usuarioId: string): void {
    this.db
      .prepare(`UPDATE tentativas_acesso SET perdoada = 1 WHERE guild_id = ? AND usuario_id = ?`)
      .run(guildId, usuarioId);
  }

  limpar(): void {
    this.db
      .prepare(`DELETE FROM tentativas_acesso WHERE criado_em <= ?`)
      .run(this.agora() - Math.max(this.limite.janelaMs, this.limite.janelaFichaMs));
  }
}

/** Senha fora das regras; a mensagem explica o que mudar. */
export class ErroSenha extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroSenha';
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
