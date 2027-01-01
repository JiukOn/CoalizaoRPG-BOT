import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { esperarDiscord } from '../src/bot/conexao.ts';
import type { Log } from '../src/core/log.ts';
import { fazerBackup, pastaDeBackup } from '../src/storage/backup.ts';
import { abrirArmazenamento } from '../src/storage/index.ts';

const DIA = 24 * 60 * 60_000;
let pasta: string;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'coalizao-'));
});
afterEach(() => {
  rmSync(pasta, { recursive: true });
});

describe('backup do banco', () => {
  it('faz uma cópia por dia que abre com os mesmos dados e apaga só as mais antigas', () => {
    const arquivo = join(pasta, 'coalizao.db');
    const dados = abrirArmazenamento(arquivo);
    dados.vinculos.aprovar('g', 'u', 'Ravi', 'm');
    const destino = pastaDeBackup(arquivo);
    const hoje = Date.UTC(2026, 11, 25);
    const copia = fazerBackup(dados.db, destino, hoje, 2);
    expect(fazerBackup(dados.db, destino, hoje, 2)).toBeNull();
    fazerBackup(dados.db, destino, hoje + DIA, 2);
    dados.fechar();

    const restaurado = abrirArmazenamento(copia ?? '');
    expect(restaurado.vinculos.ehDono('g', 'u', 'Ravi')).toBe(true);
    restaurado.fechar();
    const outro = abrirArmazenamento(':memory:');
    fazerBackup(outro.db, destino, hoje + 2 * DIA, 2);
    outro.fechar();
    expect(readdirSync(destino).filter((n) => n.endsWith('.db'))).toEqual([
      'coalizao-2026-12-26.db',
      'coalizao-2026-12-27.db',
    ]);
  });
});

describe('esperarDiscord', () => {
  it('insiste até o Discord responder', async () => {
    const respostas = [new Error('sem rede'), new Response(null, { status: 503 }), new Response()];
    const buscar = (() => {
      const r = respostas.shift();
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    }) as unknown as typeof fetch;
    const esperas: number[] = [];
    await esperarDiscord({ warn: () => undefined } as unknown as Log, buscar, (ms) => {
      esperas.push(ms);
      return Promise.resolve();
    });
    expect(esperas).toEqual([5_000, 10_000]);
  });
});
