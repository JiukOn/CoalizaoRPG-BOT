import { readdirSync, readFileSync } from 'node:fs';

const PASTA = new URL('../knowledge/public/', import.meta.url);

export interface PaginaRegra {
  slug: string;
  titulo: string;
  corpo: string;
}

export function lerRegras(): PaginaRegra[] {
  return readdirSync(PASTA)
    .filter((n) => n.endsWith('.md'))
    .sort()
    .flatMap((arquivo) => {
      const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(
        readFileSync(new URL(arquivo, PASTA), 'utf8'),
      );
      const [, cabecalho = '', corpo = ''] = m ?? [];
      const titulo = /^titulo:\s*(.+)$/m.exec(cabecalho)?.[1]?.trim();
      if (!titulo || !/^tags:\s*regra\b/m.test(cabecalho)) return [];
      return [{ slug: arquivo.replace(/^\d+-|\.md$/g, ''), titulo, corpo }];
    });
}

export function formatarRegra(p: PaginaRegra, escapar: (texto: string) => string): string[] {
  const linhas = p.corpo
    .split(/\r?\n/)
    .map((l) => l.replace(/_{2,}/g, '').trim())
    .filter((l) => l !== '');
  return linhas.flatMap((linha, n) => {
    const titulo = linha.replace(/:$/, '');
    if (n === 0 && linha.length <= 60) return [];
    if (linha.length <= 60 && !/[.!"”]$/.test(titulo) && !titulo.includes(': ')) {
      return [`## ${escapar(titulo)}`, ''];
    }
    const termo = /^([^:.]{2,60}): (.+)$/.exec(linha);
    return termo?.[1] && termo[2]
      ? [`**${escapar(termo[1])}:** ${escapar(termo[2])}`, '']
      : [escapar(linha), ''];
  });
}
