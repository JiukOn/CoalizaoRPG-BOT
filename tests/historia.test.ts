import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ID_HISTORIA, lerArquivo, participantesDe } from '../src/oraculo/conhecimento.ts';

/** Confere os arquivos de `knowledge/public/historia/`: um evento (H…) ou documento (L…) cada. */
const PASTA = new URL('../knowledge/public/historia/', import.meta.url);
const nomes = readdirSync(PASTA)
  .filter((n) => n.endsWith('.md'))
  .sort();
const arquivos = nomes.map((nome) => ({
  nome,
  ...lerArquivo(readFileSync(new URL(nome, PASTA), 'utf8')),
}));

describe('história da campanha', () => {
  it('tem eventos e documentos', () => {
    expect(arquivos.some((a) => a.meta.id?.startsWith('H'))).toBe(true);
    expect(arquivos.some((a) => a.meta.id?.startsWith('L'))).toBe(true);
  });

  it.each(arquivos)('$nome tem cabeçalho completo e nome igual ao ID', (a) => {
    expect(a.meta.id, 'campo id').toMatch(ID_HISTORIA);
    expect(a.nome.startsWith(`${a.meta.id ?? ''}-`), 'nome começa com o ID').toBe(true);
    expect(a.nome, 'nome em minúsculas, sem acento nem espaço').toMatch(
      /^[HL]\d{3}-[a-z0-9-]+\.md$/,
    );
    for (const campo of ['titulo', 'resumo', 'palavras', 'fontes'])
      expect(a.meta[campo], `campo ${campo}`).toBeTruthy();
    if (a.meta.id?.startsWith('H')) {
      // Todos que aparecem no evento, cada um com o que fez: "Polaris (vira PK); Ravi (…)".
      const quem = participantesDe(a.meta.personagens);
      expect(quem.length, 'campo personagens').toBeGreaterThan(0);
      for (const p of quem) expect(p.papel, `papel de ${p.nome}`).not.toBe('');
    }
    expect(a.corpo.length, 'corpo').toBeGreaterThan(100);
    // O resumo vai em toda pergunta sobre história: precisa ser curto.
    expect(a.meta.resumo?.length ?? 0, 'resumo curto').toBeLessThanOrEqual(220);
  });

  it('não repete IDs', () => {
    const ids = arquivos.map((a) => a.meta.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('os IDs citados no texto existem', () => {
    const ids = new Set(arquivos.map((a) => a.meta.id));
    for (const a of arquivos)
      for (const [citado] of `${a.corpo} ${a.meta.fontes ?? ''}`.matchAll(/\b[HL]\d{3}\b/g))
        expect(ids.has(citado), `${a.nome} cita ${citado}`).toBe(true);
  });
});
