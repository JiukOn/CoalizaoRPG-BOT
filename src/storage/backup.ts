import { chmodSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Banco } from './banco.ts';

const NOME = /^coalizao-\d{4}-\d{2}-\d{2}\.db$/;
const COPIAS = 14;

export function pastaDeBackup(arquivoDoBanco: string): string {
  return join(dirname(arquivoDoBanco), 'backups');
}

export function pastaDasCampanhas(arquivoDoBanco: string): string {
  return arquivoDoBanco === ':memory:'
    ? join(tmpdir(), 'coalizao-campanhas')
    : join(dirname(arquivoDoBanco), 'campanhas');
}

export function fazerBackup(
  db: Banco,
  pasta: string,
  agora: number = Date.now(),
  copias = COPIAS,
): string | null {
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const nome = `coalizao-${new Date(agora).toISOString().slice(0, 10)}.db`;
  const destino = join(pasta, nome);
  if (statSync(destino, { throwIfNoEntry: false })) return null;
  const parcial = join(pasta, '.parcial.db');
  rmSync(parcial, { force: true });
  db.prepare('VACUUM INTO ?').run(parcial);
  chmodSync(parcial, 0o600);
  renameSync(parcial, destino);
  const antigas = readdirSync(pasta)
    .filter((n) => NOME.test(n))
    .sort()
    .slice(0, -copias);
  for (const n of antigas) rmSync(join(pasta, n));
  return destino;
}
