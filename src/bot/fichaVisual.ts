import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type EmbedBuilder } from 'discord.js';
import { ATRIBUTOS, NOME_ATRIBUTO } from '../core/atributos.ts';
import { limitesDe } from '../core/limites.ts';
import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha, Personagem } from '../core/ficha.ts';
import { NOME_SLOT } from '../sheets/layout.ts';
import { SEP } from './comando.ts';
import { COR, LIMITE, cortar, embed, paginarLinhas, seguro, sinal } from './visual.ts';

export const PAGINAS = ['resumo', 'atributos', 'equipamento', 'inventario', 'habilidades'] as const;
export type Pagina = (typeof PAGINAS)[number] | 'outros';

const ROTULO_PAGINA: Record<Pagina, string> = {
  resumo: 'Resumo',
  atributos: 'Atributos',
  equipamento: 'Equipamento',
  inventario: 'Inventário',
  habilidades: 'Habilidades',
  outros: 'Outros personagens',
};

export const PREFIXO_FICHA = 'ficha';

export function ehPagina(p: string): p is Pagina {
  return p === 'outros' || (PAGINAS as readonly string[]).includes(p);
}

/** customId de um botão de página: "ficha|atributos|Ravi". */
export function idBotaoFicha(pagina: Pagina, aba: string): string | null {
  const id = [PREFIXO_FICHA, pagina, aba].join(SEP);
  return id.length <= 100 ? id : null;
}

export function lerIdBotaoFicha(id: string): { pagina: Pagina; aba: string } | null {
  const [prefixo, pagina, ...resto] = id.split(SEP);
  const aba = resto.join(SEP);
  if (prefixo !== PREFIXO_FICHA || !pagina || !ehPagina(pagina) || !aba) return null;
  return { pagina, aba };
}

export function botoesFicha(
  aba: string,
  atual: Pagina,
  outros = false,
): ActionRowBuilder<ButtonBuilder>[] {
  const botoes: ButtonBuilder[] = [];
  for (const p of outros ? ([...PAGINAS, 'outros'] as const) : PAGINAS) {
    const id = idBotaoFicha(p, aba);
    if (!id) return [];
    botoes.push(
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(ROTULO_PAGINA[p])
        .setStyle(p === atual ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(p === atual),
    );
  }
  const linhas = [new ActionRowBuilder<ButtonBuilder>().addComponents(botoes.slice(0, 5))];
  if (botoes.length > 5) {
    linhas.push(new ActionRowBuilder<ButtonBuilder>().addComponents(botoes.slice(5)));
  }
  return linhas;
}

const ou = (v: string | number | null | undefined, padrao = 'Não informado') =>
  v === null || v === undefined || v === '' ? padrao : seguro(String(v));

function campo(e: EmbedBuilder, nome: string, valor: string, inline = true): void {
  e.addFields({ name: nome, value: cortar(valor || 'Não informado', LIMITE.campo), inline });
}

function resumo(e: EmbedBuilder, f: Ficha): void {
  const xp = f.xp ? `${f.xp.atual}${f.xp.proximo ? `/${f.xp.proximo}` : ''}` : null;
  campo(e, 'Nível', ou(f.nivel));
  campo(e, 'XP', ou(xp));
  campo(e, 'Dinheiro', ou(f.dinheiro));
  campo(e, 'Espécie', ou(f.especie));
  campo(e, 'Classe', ou(f.classe));
  campo(e, 'Idade', ou(f.idade));
  campo(e, 'Personalidade', ou(f.personalidade));
  campo(e, 'Aura', ou(f.aura));
  campo(e, 'Guilda', ou(f.guilda));
  if (f.efeito) campo(e, 'Efeito', seguro(f.efeito), false);
  if (f.tendencias) campo(e, 'Tendências', seguro(f.tendencias), false);
  if (f.historia) campo(e, 'História', seguro(f.historia), false);
  if (f.observacao) campo(e, 'Observação', seguro(f.observacao), false);
  if (f.extras.length) {
    campo(e, 'Outros personagens nesta aba', f.extras.map((x) => ou(x.nome)).join(', '), false);
  }
}

function atributos(e: EmbedBuilder, p: Personagem): void {
  const linhas = ATRIBUTOS.map((a) => {
    const v = p.atributos[a];
    const ajuste = v.mais || v.menos ? ` *(ajuste ${sinal(v.mais - v.menos)})*` : '';
    return `**${NOME_ATRIBUTO[a]}** (${a}): ${v.final}${ajuste} · bônus **${sinal(v.bonus)}**`;
  });
  e.setDescription(linhas.join('\n'));
  e.setFooter({ text: 'O bônus é 1 a cada 5 pontos finais e é ele que entra nos testes.' });
  const l = limitesDe(p);
  e.addFields({
    name: 'Limites',
    value: [
      `Carga: até **${l.cargaKg} kg**`,
      `Movimento: até **${l.metrosPorTurno} m** por turno e **${l.quilometrosPorDia} km** por dia`,
      `Alcance da aura: **${l.alcanceAura} m**`,
    ].join('\n'),
  });
}

function equipamento(e: EmbedBuilder, p: Personagem): void {
  const linhas = Object.entries(p.equipamento).flatMap(([slot, item]) => {
    if (!item) return [];
    const nome = (NOME_SLOT as Partial<Record<string, string>>)[slot] ?? slot;
    const extra = [item.atributo, item.caracteristica].filter(Boolean).map((x) => seguro(x ?? ''));
    return [
      `**${seguro(nome)}:** ${seguro(item.nome)}${extra.length ? ` · ${extra.join(' · ')}` : ''}`,
    ];
  });
  e.setDescription(linhas.length ? linhas.join('\n') : 'Nenhum item equipado.');
}

function inventario(e: EmbedBuilder, p: Personagem): void {
  if (!p.inventario.length) {
    e.setDescription('O inventário está vazio.');
    return;
  }
  const linhas = p.inventario.map(
    (i) => `• ${seguro(i.nome)}${i.quantidade > 1 ? ` ×${i.quantidade}` : ''}`,
  );
  const blocos = paginarLinhas(linhas);
  e.setDescription(blocos[0] ?? '');
  blocos.slice(1, 6).forEach((b) => {
    campo(e, '​', b, false);
  });
  const n = p.inventario.length;
  e.setFooter({ text: n === 1 ? '1 item no inventário' : `${n} itens no inventário` });
}

function habilidades(e: EmbedBuilder, p: Personagem, catalogo: Catalogo): void {
  const descrever = (nome: string) => {
    const achadas = catalogo.habilidades.exatos(nome);
    const tipo = achadas.length
      ? ` *(${[...new Set(achadas.map((h) => h.tipo.toLowerCase()))].join(' ou ')})*`
      : '';
    return `• ${seguro(nome)}${tipo}`;
  };
  if (p.legado) campo(e, 'Legado', descrever(p.legado), false);
  const blocos = paginarLinhas(p.habilidades.map(descrever));
  if (blocos.length === 0 && !p.legado) e.setDescription('Nenhuma habilidade registrada.');
  blocos.slice(0, 5).forEach((b, n) => {
    campo(e, n === 0 ? 'Habilidades' : '​', b, false);
  });
  e.setFooter({ text: 'Para ler o que uma habilidade faz, use /habilidade.' });
}

function outrosPersonagens(e: EmbedBuilder, f: Ficha): void {
  if (!f.extras.length) e.setDescription('Não há outros personagens nesta aba.');
  for (const p of f.extras) {
    const itens = Object.values(p.equipamento).flatMap((x) => (x ? [x.nome] : []));
    const partes: [string, string][] = [
      ['Nível', String(p.nivel ?? '')],
      ['Espécie', p.especie ?? ''],
      ['Classe', p.classe ?? ''],
      ['Atributos', ATRIBUTOS.map((a) => `${a} ${p.atributos[a].final}`).join(', ')],
      ['Habilidades', [p.legado, ...p.habilidades].filter(Boolean).join(', ')],
      ['Equipamento', itens.join(', ')],
      ['Inventário', p.inventario.map((x) => x.texto).join(', ')],
    ];
    const linhas = partes.filter(([, v]) => v).map(([n, v]) => `**${n}:** ${seguro(v)}`);
    campo(e, cortar(p.nome ?? 'Sem nome', 100), linhas.join('\n'), false);
  }
}

/** Monta a página pedida da ficha. */
export function paginaFicha(f: Ficha, pagina: Pagina, catalogo: Catalogo): EmbedBuilder {
  const titulo = f.apelido ? `${f.nome ?? f.aba} "${f.apelido}"` : (f.nome ?? f.aba);
  const e = embed(`${titulo} · ${ROTULO_PAGINA[pagina]}`, COR.principal);
  if (f.fraseDeEfeito && pagina === 'resumo') e.setDescription(`*“${seguro(f.fraseDeEfeito)}”*`);
  switch (pagina) {
    case 'resumo':
      resumo(e, f);
      break;
    case 'atributos':
      atributos(e, f);
      break;
    case 'equipamento':
      equipamento(e, f);
      break;
    case 'inventario':
      inventario(e, f);
      break;
    case 'habilidades':
      habilidades(e, f, catalogo);
      break;
    case 'outros':
      outrosPersonagens(e, f);
      break;
  }
  if (!e.data.footer) e.setFooter({ text: `Aba na planilha: ${f.aba}` });
  return e;
}
