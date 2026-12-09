import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRACOES, migrar, transacao } from '../src/storage/banco.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import {
  ErroSenha,
  gerarCodigo,
  normalizarCodigo,
  problemaDaSenha,
} from '../src/storage/acessos.ts';
import { ErroFichaCheia, ErroVinculo } from '../src/storage/vinculos.ts';

const G = '100';
const MESTRE = '900';
let agora = 1_000;
let a: Armazenamento;

beforeEach(() => {
  agora = 1_000;
  a = abrirArmazenamento(':memory:', {
    agora: () => agora,
    memoria: { limite: 3, validadeMs: 500 },
  });
});
afterEach(() => {
  a.fechar();
});

describe('banco', () => {
  it('aplica as migrações uma vez só', () => {
    const db = new DatabaseSync(':memory:');
    expect(migrar(db)).toBe(MIGRACOES.length);
    expect(migrar(db)).toBe(MIGRACOES.length);
    db.close();
  });

  it('recusa banco mais novo que o código', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`PRAGMA user_version = ${MIGRACOES.length + 1}`);
    expect(() => migrar(db)).toThrow(/mais nova/);
    db.close();
  });

  it('desfaz a transação em caso de erro, inclusive aninhada', () => {
    expect(() =>
      transacao(a.db, () => {
        a.servidores.alterar(G, { planilhaId: 'x' });
        transacao(a.db, () => a.servidores.alterar(G, { cargoMestre: '1' }));
        throw new Error('falhou');
      }),
    ).toThrow('falhou');
    expect(a.servidores.obter(G)).toBeUndefined();
  });

  it('cria o arquivo e a pasta em disco', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'coalizao-'));
    try {
      const disco = abrirArmazenamento(join(pasta, 'sub', 'bot.db'));
      disco.servidores.alterar(G, { planilhaId: 'abc' });
      disco.fechar();
      const reaberto = abrirArmazenamento(join(pasta, 'sub', 'bot.db'));
      expect(reaberto.servidores.obter(G)?.planilhaId).toBe('abc');
      reaberto.fechar();
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});

describe('vínculos', () => {
  it('pedido pendente só vale depois da aprovação', () => {
    const v = a.vinculos.solicitar(G, 'u1', 'Ravi');
    expect(v.status).toBe('pendente');
    expect(a.vinculos.ativo(G, 'u1')).toBeUndefined();
    expect(a.vinculos.pendentes(G)).toHaveLength(1);

    const aprovado = a.vinculos.aprovar(G, 'u1', 'ravi', MESTRE);
    expect(aprovado).toMatchObject({ status: 'aprovado', ativo: true, aprovadoPor: MESTRE });
    expect(a.vinculos.pendentes(G)).toHaveLength(0);
    expect(a.vinculos.donosDe(G, 'RAVI').map((x) => x.usuarioId)).toEqual(['u1']);
    expect(a.vinculos.ehDono(G, 'u1', 'RAVI')).toBe(true);
  });

  it('uma aba tem no máximo 2 contas por servidor', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    a.vinculos.aprovar(G, 'u2', 'Ravi', MESTRE);
    expect(a.vinculos.temVaga(G, 'Ravi')).toBe(false);
    expect(() => a.vinculos.solicitar(G, 'u3', 'Ravi')).toThrow(ErroVinculo);
    expect(() => a.vinculos.aprovar(G, 'u3', 'Ravi', MESTRE)).toThrow(ErroFichaCheia);
    // Outro servidor é independente.
    expect(a.vinculos.aprovar('200', 'u3', 'Ravi', MESTRE).status).toBe('aprovado');
  });

  it('quando a aba lota, os pedidos concorrentes são descartados', () => {
    a.vinculos.solicitar(G, 'u1', 'Ravi');
    a.vinculos.solicitar(G, 'u2', 'Ravi');
    a.vinculos.solicitar(G, 'u3', 'Ravi');
    a.vinculos.aprovar(G, 'u2', 'Ravi', MESTRE);
    expect(a.vinculos.pendentes(G).map((p) => p.usuarioId)).toEqual(['u1', 'u3']);
    a.vinculos.aprovar(G, 'u3', 'Ravi', MESTRE);
    expect(a.vinculos.pendentes(G)).toEqual([]);
  });

  it('entrar com código liga a conta, ativa o personagem e substitui quando cheia', () => {
    a.vinculos.aprovar(G, 'u1', 'Ling', MESTRE);
    const r = a.vinculos.entrar(G, 'u1', 'Ravi');
    expect(r.substituido).toBeNull();
    expect(r.vinculo).toMatchObject({ aba: 'Ravi', ativo: true, aprovadoPor: 'codigo' });
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ravi');
    // Entrar de novo é idempotente.
    expect(a.vinculos.entrar(G, 'u1', 'Ravi').substituido).toBeNull();

    agora += 1;
    a.vinculos.entrar(G, 'u2', 'Ravi');
    const cheia = (() => {
      try {
        a.vinculos.entrar(G, 'u3', 'Ravi');
      } catch (e) {
        return e;
      }
    })();
    expect(cheia).toBeInstanceOf(ErroFichaCheia);
    expect((cheia as ErroFichaCheia).contas).toEqual(['u1', 'u2']);
    // Substituir só aceita uma das contas atuais.
    expect(() => a.vinculos.entrar(G, 'u3', 'Ravi', 'u9')).toThrow(ErroFichaCheia);

    const troca = a.vinculos.entrar(G, 'u3', 'Ravi', 'u1');
    expect(troca.substituido).toBe('u1');
    expect(
      a.vinculos
        .donosDe(G, 'Ravi')
        .map((x) => x.usuarioId)
        .sort(),
    ).toEqual(['u2', 'u3']);
    // u1 perdeu Ravi e o outro personagem dele volta a ser o ativo.
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ling');
  });

  it('jogador com vários personagens troca o ativo', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    agora++;
    a.vinculos.aprovar(G, 'u1', 'Ling', MESTRE);
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ravi');
    a.vinculos.definirAtivo(G, 'u1', 'ling');
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ling');
    expect(a.vinculos.personagens(G, 'u1').map((v) => v.aba)).toEqual(['Ravi', 'Ling']);
    expect(() => a.vinculos.definirAtivo(G, 'u1', 'Lobo')).toThrow(ErroVinculo);
  });

  it('ao remover o ativo, outro personagem assume', () => {
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    agora++;
    a.vinculos.aprovar(G, 'u1', 'Ling', MESTRE);
    expect(a.vinculos.remover(G, 'u1', 'Ravi')).toBe(true);
    expect(a.vinculos.ativo(G, 'u1')?.aba).toBe('Ling');
    expect(a.vinculos.remover(G, 'u1', 'Ravi')).toBe(false);
  });
});

describe('servidores', () => {
  it('altera só os campos informados e limpa com null', () => {
    a.servidores.alterar(G, { planilhaId: 'p', cargoMestre: 'm' });
    agora = 2_000;
    const c = a.servidores.alterar(G, { cargoMestre: null, provedorIa: 'anthropic' });
    expect(c).toMatchObject({
      planilhaId: 'p',
      cargoMestre: null,
      provedorIa: 'anthropic',
      atualizadoEm: 2_000,
    });
  });

  it('esquecer apaga todos os dados do servidor', () => {
    a.servidores.alterar(G, { planilhaId: 'p' });
    a.vinculos.aprovar(G, 'u1', 'Ravi', MESTRE);
    a.memoria.adicionar(G, 'u1', 'usuario', 'oi');
    a.servidores.esquecer(G);
    expect(a.servidores.obter(G)).toBeUndefined();
    expect(a.vinculos.todos(G)).toEqual([]);
    expect(a.memoria.historico(G, 'u1')).toEqual([]);
  });
});

describe('iniciativas', () => {
  it('salva, lê, encerra e limpa', () => {
    const participantes = [{ nome: 'Ravi', bonus: 1, rolagem: 14, resultado: 15 }];
    a.iniciativas.salvar(G, 'c1', { participantes, turno: 0 });
    expect(a.iniciativas.obter(G, 'c1')?.participantes).toEqual(participantes);
    a.iniciativas.salvar(G, 'c1', { participantes, turno: 1 });
    expect(a.iniciativas.obter(G, 'c1')?.turno).toBe(1);
    expect(a.iniciativas.encerrar(G, 'c1')).toBe(true);
    expect(a.iniciativas.obter(G, 'c1')).toBeUndefined();

    a.iniciativas.salvar(G, 'c2', { participantes, turno: 0 });
    agora += 10_000;
    expect(a.iniciativas.limpar(5_000)).toBe(1);
  });
});

describe('memória do Oráculo', () => {
  it('guarda só as mais recentes e esquece as vencidas', () => {
    for (const t of ['1', '2', '3', '4']) a.memoria.adicionar(G, 'u1', 'usuario', t);
    expect(a.memoria.historico(G, 'u1').map((m) => m.texto)).toEqual(['2', '3', '4']);
    expect(a.memoria.historico(G, 'u2')).toEqual([]);
    agora += 600;
    expect(a.memoria.historico(G, 'u1')).toEqual([]);
    expect(a.memoria.limpar()).toBe(3);
  });
});

describe('auditoria', () => {
  it('registra e filtra por alvo', () => {
    a.auditoria.registrar({
      guildId: G,
      usuarioId: MESTRE,
      acao: 'ficha.editar',
      alvo: 'Ravi',
      detalhes: { campo: 'nivel', de: 5, para: 6 },
    });
    a.auditoria.registrar({ guildId: G, usuarioId: MESTRE, acao: 'vinculo.aprovar', alvo: 'Ling' });
    const ravi = a.auditoria.recentes(G, 10, 'Ravi');
    expect(ravi).toHaveLength(1);
    expect(ravi[0]?.detalhes).toEqual({ campo: 'nivel', de: 5, para: 6 });
    expect(a.auditoria.recentes(G).map((r) => r.acao)).toEqual(['vinculo.aprovar', 'ficha.editar']);
  });
});

describe('códigos de acesso', () => {
  it('gera códigos legíveis e aceita digitação solta', () => {
    const c = gerarCodigo();
    expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(normalizarCodigo(' abcd efgh-jk2m ')).toBe('ABCDEFGHJK2M');
  });

  it('confere o código, guarda só o hash e invalida o anterior', () => {
    const c1 = a.acessos.gerar(G, 'Ravi', MESTRE);
    expect(a.acessos.conferir(G, 'ravi', c1.toLowerCase().replaceAll('-', ' '))).toBe(true);
    expect(a.acessos.conferir(G, 'Ravi', 'AAAA-AAAA-AAAA')).toBe(false);
    expect(a.acessos.conferir(G, 'Ling', c1)).toBe(false);
    expect(a.acessos.conferir('200', 'Ravi', c1)).toBe(false);
    const linha = a.db.prepare('SELECT * FROM codigos_acesso').get() as Record<string, unknown>;
    expect(JSON.stringify(linha)).not.toContain(c1.replaceAll('-', ''));

    const c2 = a.acessos.gerar(G, 'Ravi', MESTRE);
    expect(a.acessos.conferir(G, 'Ravi', c1)).toBe(false);
    expect(a.acessos.conferir(G, 'Ravi', c2)).toBe(true);
    expect(a.acessos.revogar(G, 'Ravi')).toBe(true);
    expect(a.acessos.conferir(G, 'Ravi', c2)).toBe(false);
  });

  it('bloqueia depois de 5 erros em 15 minutos', () => {
    for (let n = 4; n >= 1; n--) expect(a.acessos.falhou(G, 'u1')).toBe(n);
    expect(a.acessos.bloqueio(G, 'u1')).toBe(0);
    expect(a.acessos.falhou(G, 'u1')).toBe(0);
    expect(a.acessos.bloqueio(G, 'u1')).toBe(15 * 60_000);
    expect(a.acessos.bloqueio(G, 'u2')).toBe(0);
    agora += 15 * 60_000;
    expect(a.acessos.bloqueio(G, 'u1')).toBe(0);
    a.acessos.falhou(G, 'u2');
    a.acessos.acertou(G, 'u2');
    expect(a.acessos.falhou(G, 'u2')).toBe(4);
  });

  it('mestre assume um personagem por um tempo', () => {
    a.assumidos.assumir(G, MESTRE, 'Ravi', 1000);
    expect(a.assumidos.atual(G, MESTRE)?.aba).toBe('Ravi');
    expect(a.assumidos.atual('200', MESTRE)).toBeUndefined();
    agora += 1000;
    expect(a.assumidos.atual(G, MESTRE)).toBeUndefined();
    a.assumidos.assumir(G, MESTRE, 'Ling', 1000);
    expect(a.assumidos.soltar(G, MESTRE)?.aba).toBe('Ling');
    expect(a.assumidos.atual(G, MESTRE)).toBeUndefined();
  });
});

describe('senhas escolhidas', () => {
  it('aplica as regras da senha', () => {
    const ok = (s: string) => problemaDaSenha(s, 'Akira');
    expect(ok('Lua#42')).toBeNull();
    expect(ok('café-7')).toBeNull();
    expect(ok('a1!')).toMatch(/de 6 a 64/);
    expect(ok('x'.repeat(65))).toMatch(/de 6 a 64/);
    expect(ok('abcdef')).toMatch(/letra, um número e um caractere especial/);
    expect(ok('abc123')).toMatch(/caractere especial/);
    expect(ok(' Lua#42')).toMatch(/espaço/);
    expect(ok('akira#1')).toMatch(/nome do personagem/);
    expect(ok('Senha1!')).toMatch(/fácil demais/);
    expect(ok('abc123!')).toMatch(/fácil demais/);
    // Base comum com tamanho e números variados já passa.
    expect(ok('senha-do-dragao-73!')).toBeNull();
  });

  it('senha é exata (diferencia maiúsculas) e substitui o código', () => {
    const codigo = a.acessos.gerar(G, 'Ravi', MESTRE);
    a.acessos.definirSenha(G, 'Ravi', 'Lua#42x', 'u1');
    expect(a.acessos.tipo(G, 'Ravi')).toBe('senha');
    expect(a.acessos.conferir(G, 'Ravi', codigo)).toBe(false);
    expect(a.acessos.conferir(G, 'Ravi', 'Lua#42x')).toBe(true);
    expect(a.acessos.conferir(G, 'Ravi', 'lua#42x')).toBe(false);
    expect(() => {
      a.acessos.definirSenha(G, 'Ravi', '123456', 'u1');
    }).toThrow(ErroSenha);
    // O mestre gera outro código: a senha deixa de valer.
    const novo = a.acessos.gerar(G, 'Ravi', MESTRE);
    expect(a.acessos.tipo(G, 'Ravi')).toBe('codigo');
    expect(a.acessos.conferir(G, 'Ravi', 'Lua#42x')).toBe(false);
    expect(a.acessos.conferir(G, 'Ravi', novo)).toBe(true);
  });

  it('trava o login do personagem depois de 20 erros em 1 hora, de qualquer conta', () => {
    for (let n = 0; n < 20; n++) {
      a.acessos.falhou(G, `u${n}`, 'Ravi');
      // Acertar outro personagem não zera a trava deste.
      a.acessos.acertou(G, `u${n}`);
    }
    expect(a.acessos.bloqueioDaFicha(G, 'ravi')).toBe(60 * 60_000);
    expect(a.acessos.bloqueioDaFicha(G, 'Ling')).toBe(0);
    expect(a.acessos.bloqueio(G, 'u1')).toBe(0);
    agora += 60 * 60_000;
    expect(a.acessos.bloqueioDaFicha(G, 'Ravi')).toBe(0);
  });
});
