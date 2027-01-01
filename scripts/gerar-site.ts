/**
 * Gera as páginas de referência do site (site/referencia/) a partir de data/ e dos comandos.
 * Os arquivos gerados não são versionados; o workflow do Pages roda isto antes de construir.
 * Uso: npm run site:gerar
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ApplicationCommandOptionType } from 'discord.js';
import { COMANDOS } from '../src/bot/comandos/index.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { tiposEfeito, tiposHabilidade, tiposItem } from '../src/core/data/schemas.ts';

import { formatarRegra, lerRegras } from './regras.ts';

const SAIDA = new URL('../site/referencia/', import.meta.url);
mkdirSync(new URL('regras/', SAIDA), { recursive: true });

/** Texto vindo dos dados: sem HTML, sem interpolação do Vue e sem quebrar tabelas. */
function t(texto: string | null | undefined): string {
  return (texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .replace(/\|/g, '&#124;')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

function escrever(nome: string, titulo: string, corpo: string[]): void {
  const aviso = '<!-- Arquivo gerado por scripts/gerar-site.ts a partir de data/. Não edite. -->';
  writeFileSync(new URL(nome, SAIDA), [aviso, '', `# ${titulo}`, '', ...corpo, ''].join('\n'));
}

const catalogo = carregarCatalogo();

for (const p of lerRegras()) {
  escrever(
    `regras/${p.slug}.md`,
    p.titulo,
    formatarRegra(p, (x) => t(x).replace(/([*_`])/g, '\\$1')),
  );
}

// --- Habilidades ---
{
  const corpo = [
    `${catalogo.habilidades.todos.length} habilidades. Use \`/habilidade\` no Discord para ver uma delas.`,
    '',
  ];
  for (const tipo of tiposHabilidade) {
    const lista = catalogo.habilidades.todos.filter((h) => h.tipo === tipo);
    if (!lista.length) continue;
    corpo.push(`## ${t(tipo)}`, '');
    for (const h of [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))) {
      corpo.push(`### ${t(h.nome)}`, '', t(h.descricao), '');
      if (h.requisitos) corpo.push(`- **Requisitos:** ${t(h.requisitos)}`);
      if (h.peculiaridades) corpo.push(`- **Peculiaridades:** ${t(h.peculiaridades)}`);
      if (h.requisitos ?? h.peculiaridades) corpo.push('');
    }
  }
  escrever('habilidades.md', 'Habilidades', corpo);
}

// --- Itens ---
{
  const campos = [
    ['subtipo', 'Subtipo'],
    ['bonus', 'Bônus'],
    ['dano', 'Dano'],
    ['defesa', 'Defesa'],
    ['distancia', 'Distância'],
    ['municao', 'Munição'],
    ['modificacao', 'Modificação'],
    ['efeito', 'Efeito'],
    ['habilidade', 'Habilidade'],
    ['requisitos', 'Requisitos'],
    ['custo', 'Custo'],
    ['durabilidade', 'Durabilidade'],
  ] as const;
  const corpo = [
    `${catalogo.itens.todos.length} itens. Use \`/item\` no Discord para ver um deles.`,
    '',
  ];
  for (const tipo of tiposItem) {
    const lista = catalogo.itens.todos.filter((i) => i.tipo === tipo);
    if (!lista.length) continue;
    corpo.push(`## ${t(tipo)}`, '');
    for (const i of [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))) {
      corpo.push(`### ${t(i.nome)}`, '', t(i.descricao), '');
      for (const [campo, rotulo] of campos) {
        const v = i[campo];
        if (v !== undefined && v !== '') corpo.push(`- **${rotulo}:** ${t(String(v))}`);
      }
      corpo.push('');
    }
  }
  escrever('itens.md', 'Itens', corpo);
}

// --- Efeitos ---
{
  const corpo = [`${catalogo.efeitos.todos.length} efeitos.`, ''];
  for (const tipo of tiposEfeito) {
    const lista = catalogo.efeitos.todos.filter((e) => e.tipo === tipo);
    if (!lista.length) continue;
    corpo.push(`## ${t(tipo)}`, '', '| Efeito | Descrição |', '| --- | --- |');
    for (const e of [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))) {
      corpo.push(`| ${t(e.nome)} | ${t(e.descricao) || '_sem descrição ainda_'} |`);
    }
    corpo.push('');
  }
  escrever('efeitos.md', 'Efeitos', corpo);
}

// --- Criação: auras, personalidades, espécies, classes e efeitos iniciais ---
{
  const tabela = (titulo: string, linhas: { nome: string; descricao: string }[]) => [
    `## ${titulo}`,
    '',
    '| Nome | Descrição |',
    '| --- | --- |',
    ...linhas.map((l) => `| ${t(l.nome)} | ${t(l.descricao)} |`),
    '',
  ];
  escrever('criacao.md', 'Opções de criação', [
    'Tudo o que pode ser escolhido ao criar um personagem com `/ficha criar`.',
    '',
    ...tabela('Espécies iniciais', [...catalogo.especiesIniciais.todos]),
    '## Classes iniciais',
    '',
    '| Classe | Habilidade inicial | Descrição |',
    '| --- | --- | --- |',
    ...catalogo.classesIniciais.todos.map(
      (c) => `| ${t(c.classe)} | ${t(c.habilidade_nome)} | ${t(c.habilidade_descricao)} |`,
    ),
    '',
    ...tabela('Auras', [...catalogo.auras.todos]),
    ...tabela('Personalidades', [...catalogo.personalidades.todos]),
    ...tabela('Efeitos psicológicos iniciais', [...catalogo.efeitosIniciais.todos]),
  ]);
}

// --- Comandos ---
{
  const TIPO: Partial<Record<ApplicationCommandOptionType, string>> = {
    [ApplicationCommandOptionType.String]: 'texto',
    [ApplicationCommandOptionType.Integer]: 'número',
    [ApplicationCommandOptionType.Number]: 'número',
    [ApplicationCommandOptionType.Boolean]: 'sim/não',
    [ApplicationCommandOptionType.User]: 'usuário',
    [ApplicationCommandOptionType.Channel]: 'canal',
    [ApplicationCommandOptionType.Role]: 'cargo',
    [ApplicationCommandOptionType.Attachment]: 'arquivo',
  };
  /** O que usamos de cada opção de comando (o tipo do discord.js não combina com exactOptionalPropertyTypes). */
  interface Opcao {
    type: ApplicationCommandOptionType;
    name: string;
    description: string;
    required?: boolean | undefined;
    options?: readonly Opcao[] | undefined;
  }
  const ehSub = (o: Opcao) =>
    o.type === ApplicationCommandOptionType.Subcommand ||
    o.type === ApplicationCommandOptionType.SubcommandGroup;

  const opcoes = (lista: readonly Opcao[] | undefined): string[] => {
    const simples = (lista ?? []).filter((o) => !ehSub(o));
    if (!simples.length) return [];
    return [
      '| Opção | Tipo | Descrição |',
      '| --- | --- | --- |',
      ...simples.map((o) => {
        const obrig = o.required ? ' (obrigatória)' : '';
        return `| \`${o.name}\`${obrig} | ${TIPO[o.type] ?? ''} | ${t(o.description)} |`;
      }),
      '',
    ];
  };

  const corpo = [
    'Todos os comandos são slash commands: digite `/` no Discord e escolha. Esta lista é gerada a partir do código do bot.',
    '',
  ];
  for (const c of COMANDOS) {
    const d = c.dados as { name: string; description: string; options?: readonly Opcao[] };
    corpo.push(`## /${d.name}`, '', t(d.description), '', ...opcoes(d.options));
    for (const sub of (d.options ?? []).filter(ehSub)) {
      corpo.push(`### /${d.name} ${sub.name}`, '', t(sub.description), '');
      corpo.push(...opcoes(sub.options));
      // Grupo de subcomandos (ex.: /configurar ia chave): um nível a mais.
      for (const neto of (sub.options ?? []).filter(ehSub)) {
        corpo.push(`#### /${d.name} ${sub.name} ${neto.name}`, '', t(neto.description), '');
        corpo.push(...opcoes(neto.options));
      }
    }
  }
  escrever('comandos.md', 'Comandos', corpo);
}

console.log(`Referência gerada em ${fileURLToPath(SAIDA)}`);
