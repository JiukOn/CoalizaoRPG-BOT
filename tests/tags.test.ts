import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerArquivo, tagsDe } from '../src/oraculo/conhecimento.ts';

/** Confere as tags dos arquivos de `knowledge/public/` contra o vocabulário de `knowledge/TAGS.md`. */
const RAIZ = new URL('../knowledge/', import.meta.url);
const TIPOS = ['regra', 'mundo', 'evento', 'documento'];

const vocabulario = new Set(
  [...readFileSync(new URL('TAGS.md', RAIZ), 'utf8').matchAll(/^- `([a-z0-9-]+)`:/gm)].map(
    (m) => m[1] ?? '',
  ),
);

function arquivosDe(url: URL, prefixo = ''): { nome: string; tags: string[] }[] {
  return readdirSync(url, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? arquivosDe(new URL(`${d.name}/`, url), `${prefixo}${d.name}/`)
      : d.name.endsWith('.md')
        ? [
            {
              nome: `${prefixo}${d.name}`,
              tags: tagsDe(lerArquivo(readFileSync(new URL(d.name, url), 'utf8')).meta),
            },
          ]
        : [],
  );
}
const arquivos = arquivosDe(new URL('public/', RAIZ));

describe('tags do conhecimento', () => {
  it('o vocabulário tem os quatro tipos', () => {
    for (const t of TIPOS) expect(vocabulario.has(t), t).toBe(true);
  });

  it.each(arquivos)('$nome usa tags do vocabulário e um único tipo', ({ tags }) => {
    expect(tags.length, 'pelo menos 2 tags').toBeGreaterThanOrEqual(2);
    expect(
      tags.filter((t) => !vocabulario.has(t)),
      'tags fora de TAGS.md',
    ).toEqual([]);
    expect(new Set(tags).size, 'tags repetidas').toBe(tags.length);
    expect(
      tags.filter((t) => TIPOS.includes(t)),
      'tipo',
    ).toHaveLength(1);
  });

  it('eventos têm tag de arco e documentos/eventos batem com o tipo', () => {
    for (const { nome, tags } of arquivos) {
      const base = nome.split('/').at(-1) ?? '';
      if (base.startsWith('H')) {
        expect(tags, nome).toContain('evento');
        expect(
          tags.some((t) => t.startsWith('arco-')),
          `${nome} sem arco`,
        ).toBe(true);
      }
      if (base.startsWith('L')) expect(tags, nome).toContain('documento');
    }
  });

  it('toda tag do vocabulário é usada por algum arquivo', () => {
    const usadas = new Set(arquivos.flatMap((a) => a.tags));
    expect([...vocabulario].filter((t) => !usadas.has(t))).toEqual([]);
  });
});
