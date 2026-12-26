import { InteractionContextType, SlashCommandBuilder, type EmbedBuilder } from 'discord.js';
import type { Catalogo } from '../../core/catalogo.ts';
import type { Efeito, Habilidade, Item } from '../../core/data/schemas.ts';
import { chaveBusca } from '../../core/text.ts';
import { responder, responderOpcoes, type Autocompletar, type Comando } from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { COR, LIMITE, cortar, embed, paginarLinhas, seguro } from '../visual.ts';

/** Opção de autocompletar com nome visível e valor diferentes. */
async function opcoes(i: Autocompletar, lista: { name: string; value: string }[]): Promise<void> {
  await i.respond(
    lista.slice(0, 25).map((o) => ({ name: cortar(o.name, 100), value: o.value.slice(0, 100) })),
  );
}

const ROTULOS_ITEM: [keyof Item, string][] = [
  ['subtipo', 'Subtipo'],
  ['dano', 'Dano'],
  ['defesa', 'Defesa'],
  ['bonus', 'Bônus'],
  ['distancia', 'Distância'],
  ['municao', 'Munição'],
  ['durabilidade', 'Durabilidade'],
  ['custo', 'Custo'],
  ['requisitos', 'Requisitos'],
];

export function embedItem(item: Item): EmbedBuilder {
  const e = embed(`🗡️ ${item.nome}`)
    .setDescription(cortar(seguro(item.descricao), LIMITE.descricao))
    .setFooter({ text: `Item #${item.id} · ${item.tipo}` });
  for (const [chave, rotulo] of ROTULOS_ITEM) {
    const v = item[chave];
    if (v !== undefined)
      e.addFields({ name: rotulo, value: cortar(seguro(String(v)), LIMITE.campo), inline: true });
  }
  for (const [chave, rotulo] of [
    ['efeito', 'Efeito'],
    ['habilidade', 'Habilidade'],
    ['modificacao', 'Modificação'],
  ] as const) {
    const v = item[chave];
    if (v) e.addFields({ name: rotulo, value: cortar(seguro(v), LIMITE.campo) });
  }
  return e;
}

export function embedHabilidade(h: Habilidade): EmbedBuilder {
  const e = embed(`✨ ${h.nome}`)
    .setDescription(cortar(seguro(h.descricao), LIMITE.descricao))
    .setFooter({ text: `Habilidade ${h.tipo.toLowerCase()}` });
  if (h.peculiaridades)
    e.addFields({ name: 'Peculiaridades', value: cortar(seguro(h.peculiaridades), LIMITE.campo) });
  if (h.requisitos)
    e.addFields({ name: 'Requisitos', value: cortar(seguro(h.requisitos), LIMITE.campo) });
  return e;
}

export function embedEfeito(f: Efeito): EmbedBuilder {
  return embed(`🌀 ${f.nome}`)
    .setDescription(
      f.descricao
        ? cortar(seguro(f.descricao), LIMITE.descricao)
        : '*Este efeito ainda não tem descrição.*',
    )
    .setFooter({ text: `Efeito #${f.id} · ${f.tipo}` });
}

/** Resolve "#12", "12" ou um nome para um item. */
export function acharItem(c: Catalogo, texto: string): Item | undefined {
  const id = /^#?(\d+)$/.exec(texto.trim());
  if (id?.[1]) return c.itemPorId(Number(id[1]));
  return c.itens.exato(texto) ?? c.itens.sugerir(texto, 1)[0];
}

export function acharHabilidades(c: Catalogo, texto: string): Habilidade[] {
  const m = /^([^|]+)\|(.+)$/.exec(texto);
  const nome = m?.[2] ?? texto;
  const achadas = c.habilidades.exatos(nome).filter((h) => !m || h.tipo === m[1]);
  return (achadas.length ? achadas : c.habilidades.sugerir(nome, 1)).slice(0, 3);
}

export function acharEfeitos(c: Catalogo, texto: string): Efeito[] {
  const id = /^#(\d+)$/.exec(texto);
  const achados = id
    ? c.efeitos.todos.filter((f) => f.id === Number(id[1]))
    : c.efeitos.exatos(texto);
  return (achados.length ? achados : c.efeitos.sugerir(texto, 1)).slice(0, 3);
}

// ---------------------------------------------------------------------------

export const itemCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('item')
    .setDescription('Mostra os detalhes de um item pelo nome ou número')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('nome')
        .setDescription('Nome do item, ou o número dele, como #12')
        .setRequired(true)
        .setAutocomplete(true),
    )
    .toJSON(),
  async executar(i, s) {
    const item = acharItem(s.catalogo, i.options.getString('nome', true));
    if (!item) {
      throw new ErroUsuario(
        'Não encontrei esse item. Use as sugestões do campo, ou veja todos com `/lista` na categoria Itens.',
      );
    }
    await responder(i, { embeds: [embedItem(item)] });
  },
  async autocompletar(i, s) {
    const termo = i.options.getFocused();
    await opcoes(
      i,
      s.catalogo.itens
        .sugerir(termo)
        .map((x) => ({ name: `${x.nome} (#${x.id}, ${x.tipo})`, value: `#${x.id}` })),
    );
  },
};

export const habilidadeCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('habilidade')
    .setDescription('Mostra o que uma habilidade faz e o que ela exige')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('nome')
        .setDescription('Nome da habilidade')
        .setRequired(true)
        .setAutocomplete(true),
    )
    .toJSON(),
  async executar(i, s) {
    const achadas = acharHabilidades(s.catalogo, i.options.getString('nome', true));
    if (!achadas.length) {
      throw new ErroUsuario(
        'Não encontrei essa habilidade. Use as sugestões do campo, ou veja todas com `/lista` na categoria Habilidades.',
      );
    }
    await responder(i, { embeds: achadas.map(embedHabilidade) });
  },
  async autocompletar(i, s) {
    const termo = i.options.getFocused();
    await opcoes(
      i,
      s.catalogo.habilidades.sugerir(termo).map((h) => ({
        name: `${h.nome} (${h.tipo.toLowerCase()})`,
        value: `${h.tipo}|${h.nome}`,
      })),
    );
  },
};

export const efeitoCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('efeito')
    .setDescription('Mostra um efeito: condições, doenças, maldições e outros')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o.setName('nome').setDescription('Nome do efeito').setRequired(true).setAutocomplete(true),
    )
    .toJSON(),
  async executar(i, s) {
    const lista = acharEfeitos(s.catalogo, i.options.getString('nome', true));
    if (!lista.length) {
      throw new ErroUsuario(
        'Não encontrei esse efeito. Use as sugestões do campo, ou veja todos com `/lista` na categoria Efeitos.',
      );
    }
    await responder(i, { embeds: lista.map(embedEfeito) });
  },
  async autocompletar(i, s) {
    const termo = i.options.getFocused();
    await opcoes(
      i,
      s.catalogo.efeitos
        .sugerir(termo)
        .map((f) => ({ name: `${f.nome} (${f.tipo})`, value: `#${f.id}` })),
    );
  },
};

// ---------------------------------------------------------------------------
// /lista
// ---------------------------------------------------------------------------

interface Detalhe {
  titulo: string;
  destaque?: string;
  descricao: string;
}

interface Categoria {
  titulo: string;
  nomes(c: Catalogo): string[];
  /** Detalhe de um registro, para categorias com descrição curta. */
  detalhe?(c: Catalogo, nome: string): Detalhe | undefined;
}

const nomeDesc = (x: { nome: string; descricao: string } | undefined) =>
  x && { titulo: x.nome, descricao: x.descricao };

export const CATEGORIAS: Record<string, Categoria> = {
  auras: {
    titulo: 'Auras',
    nomes: (c) => c.auras.todos.map((x) => x.nome),
    detalhe: (c, n) => nomeDesc(c.auras.exato(n)),
  },
  personalidades: {
    titulo: 'Personalidades',
    nomes: (c) => c.personalidades.todos.map((x) => x.nome),
    detalhe: (c, n) => nomeDesc(c.personalidades.exato(n)),
  },
  especies: {
    titulo: 'Espécies',
    nomes: (c) => c.especiesIniciais.todos.map((x) => x.nome),
    detalhe: (c, n) => nomeDesc(c.especiesIniciais.exato(n)),
  },
  classes: {
    titulo: 'Classes iniciais',
    nomes: (c) => c.classesIniciais.todos.map((x) => x.classe),
    detalhe: (c, n) => {
      const x = c.classesIniciais.exato(n);
      return (
        x && {
          titulo: x.classe,
          destaque: x.habilidade_nome,
          descricao: x.habilidade_descricao,
        }
      );
    },
  },
  efeitos_iniciais: {
    titulo: 'Efeitos iniciais',
    nomes: (c) => c.efeitosIniciais.todos.map((x) => x.nome),
    detalhe: (c, n) => nomeDesc(c.efeitosIniciais.exato(n)),
  },
  efeitos: {
    titulo: 'Efeitos',
    nomes: (c) => c.efeitos.todos.map((x) => `${x.nome} *(${x.tipo})*`),
  },
  habilidades: {
    titulo: 'Habilidades',
    nomes: (c) => c.habilidades.todos.map((x) => `${x.nome} *(${x.tipo.toLowerCase()})*`),
  },
  itens: {
    titulo: 'Itens',
    nomes: (c) => c.itens.todos.map((x) => `#${x.id} ${x.nome} *(${x.tipo})*`),
  },
};

const ESCOLHAS_CATEGORIA = Object.entries(CATEGORIAS).map(([value, c]) => ({
  name: c.titulo,
  value,
}));

export function paginaDaLista(c: Catalogo, cat: Categoria, pedida: number) {
  const paginas = paginarLinhas(
    cat.nomes(c).map((n) => `• ${n}`),
    2000,
  );
  const total = Math.max(paginas.length, 1);
  const pagina = Math.min(Math.max(pedida, 1), total);
  return { pagina, total, texto: paginas[pagina - 1] ?? 'Esta lista está vazia.' };
}

export const listaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('lista')
    .setDescription(
      'Lista auras, espécies, classes, itens e mais, ou mostra os detalhes de um deles',
    )
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('categoria')
        .setDescription('O que listar')
        .setRequired(true)
        .addChoices(...ESCOLHAS_CATEGORIA),
    )
    .addStringOption((o) =>
      o
        .setName('nome')
        .setDescription('Mostra os detalhes deste item da lista')
        .setAutocomplete(true),
    )
    .addIntegerOption((o) =>
      o.setName('página').setDescription('Qual página da lista mostrar').setMinValue(1),
    )
    .toJSON(),

  async executar(i, s) {
    const chave = i.options.getString('categoria', true);
    const cat = CATEGORIAS[chave];
    if (!cat) throw new ErroUsuario('Essa categoria não existe. Escolha uma da lista.');
    const nome = i.options.getString('nome');

    if (nome) {
      if (chave === 'itens') {
        const item = acharItem(s.catalogo, nome);
        if (item) return responder(i, { embeds: [embedItem(item)] });
      } else if (chave === 'habilidades') {
        const h = s.catalogo.habilidades.exatos(nome);
        if (h.length) return responder(i, { embeds: h.slice(0, 3).map(embedHabilidade) });
      } else if (chave === 'efeitos') {
        const f = s.catalogo.efeitos.exatos(nome);
        if (f.length) return responder(i, { embeds: f.slice(0, 3).map(embedEfeito) });
      } else {
        const d = cat.detalhe?.(s.catalogo, nome);
        if (d) {
          const destaque = d.destaque ? `**${seguro(d.destaque)}:** ` : '';
          return responder(i, {
            embeds: [
              embed(d.titulo)
                .setDescription(cortar(destaque + seguro(d.descricao), LIMITE.descricao))
                .setFooter({ text: cat.titulo }),
            ],
          });
        }
      }
      throw new ErroUsuario(`Não encontrei "${nome}" em ${cat.titulo}. Use as sugestões do campo.`);
    }

    const { pagina, total, texto } = paginaDaLista(
      s.catalogo,
      cat,
      i.options.getInteger('página') ?? 1,
    );
    await responder(i, {
      embeds: [
        embed(`📚 ${cat.titulo}`, COR.principal)
          .setDescription(texto)
          .setFooter({
            text: `Página ${pagina} de ${total} · Para ver os detalhes de um, preencha o campo nome`,
          }),
      ],
    });
  },

  async autocompletar(i, s) {
    const cat = CATEGORIAS[i.options.getString('categoria') ?? ''];
    if (!cat) return responderOpcoes(i, []);
    const termo = chaveBusca(i.options.getFocused());
    const nomes = cat
      .nomes(s.catalogo)
      .map((n) => n.replace(/ \*\(.*\)\*$/, '').replace(/^#\d+ /, ''))
      .filter((n) => chaveBusca(n).includes(termo));
    await responderOpcoes(i, nomes);
  },
};

export const comandosCatalogo = [itemCmd, habilidadeCmd, efeitoCmd, listaCmd];
