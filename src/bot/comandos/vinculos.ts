import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import {
  adiar,
  exigirJogador,
  exigirMestre,
  responder,
  responderOpcoes,
  type Comando,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { COR, embed, paginarLinhas, seguro } from '../visual.ts';
import { sugerirPersonagens } from './ficha.ts';

export const personagemCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('personagem')
    .setDescription('Seus personagens neste servidor')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('pedir')
        .setDescription('Pede ao mestre para vincular uma ficha a você')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('trocar')
        .setDescription('Escolhe qual dos seus personagens está ativo')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) => sc.setName('meus').setDescription('Lista seus personagens'))
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    const sub = i.options.getSubcommand();
    const v = s.dados.vinculos;

    if (sub === 'meus') {
      const meus = v.personagens(i.guildId, i.user.id);
      const pendentes = v.pendentes(i.guildId).filter((p) => p.usuarioId === i.user.id);
      const linhas = [
        ...meus.map((p) => `${p.ativo ? '⭐' : '•'} ${seguro(p.aba)}`),
        ...pendentes.map((p) => `⏳ ${seguro(p.aba)} _(aguardando o mestre)_`),
      ];
      await responder(i, {
        privado: true,
        embeds: [
          embed('Seus personagens').setDescription(
            linhas.join('\n') || 'Nenhum ainda. Use `/personagem pedir` ou `/ficha criar`.',
          ),
        ],
      });
      return;
    }

    if (sub === 'trocar') {
      const r = v.definirAtivo(i.guildId, i.user.id, i.options.getString('personagem', true));
      await responder(i, {
        privado: true,
        embeds: [
          embed('⭐ Personagem ativo', COR.sucesso).setDescription(
            `Agora você joga com **${seguro(r.aba)}**.`,
          ),
        ],
      });
      return;
    }

    // pedir
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');
    const r = v.solicitar(i.guildId, i.user.id, aba);
    const texto =
      r.status === 'aprovado'
        ? `**${seguro(aba)}** já é seu.`
        : `Pedido enviado. Um mestre precisa aprovar com \`/vinculo aprovar\`.`;
    await responder(i, { embeds: [embed('Vínculo', COR.principal).setDescription(texto)] });
  },

  async autocompletar(i, s) {
    if (i.options.getSubcommand() === 'trocar') {
      const termo = i.options.getFocused().toLowerCase();
      const meus = s.dados.vinculos.personagens(i.guildId, i.user.id).map((p) => p.aba);
      await responderOpcoes(
        i,
        meus.filter((a) => a.toLowerCase().includes(termo)),
      );
      return;
    }
    // Para pedir, sugere só abas sem dono.
    const termo = i.options.getFocused().toLowerCase();
    const abas = await s.fichas(i.guildId).listarPersonagens();
    const livres = abas.filter((a) => !s.dados.vinculos.donoDe(i.guildId, a));
    await responderOpcoes(
      i,
      livres.filter((a) => a.toLowerCase().includes(termo)),
    );
  },
};

export const vinculoCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('vinculo')
    .setDescription('(Mestre) Liga jogadores a fichas')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('aprovar')
        .setDescription('Vincula uma ficha a um jogador (aprova o pedido, se houver)')
        .addUserOption((o) => o.setName('jogador').setDescription('Jogador').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('remover')
        .setDescription('Desfaz um vínculo ou recusa um pedido')
        .addUserOption((o) => o.setName('jogador').setDescription('Jogador').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) => sc.setName('pendentes').setDescription('Pedidos aguardando aprovação'))
    .addSubcommand((sc) => sc.setName('lista').setDescription('Quem joga com qual personagem'))
    .toJSON(),

  async executar(i, s) {
    exigirMestre(i, s);
    const sub = i.options.getSubcommand();
    const v = s.dados.vinculos;

    if (sub === 'pendentes' || sub === 'lista') {
      const itens = sub === 'pendentes' ? v.pendentes(i.guildId) : v.todos(i.guildId);
      const linhas = itens.map(
        (x) => `<@${x.usuarioId}> → **${seguro(x.aba)}**${x.ativo ? ' ⭐' : ''}`,
      );
      const [primeiro, ...resto] = paginarLinhas(linhas, 4000);
      await responder(i, {
        privado: true,
        embeds: [
          embed(sub === 'pendentes' ? '⏳ Pedidos pendentes' : '🔗 Vínculos').setDescription(
            primeiro ?? 'Nada por aqui.',
          ),
          ...resto.slice(0, 4).map((b) => embed('…').setDescription(b)),
        ],
      });
      return;
    }

    const jogador = i.options.getUser('jogador', true);
    if (jogador.bot) throw new ErroUsuario('Bots não jogam (ainda).');
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');

    if (sub === 'aprovar') {
      v.aprovar(i.guildId, jogador.id, aba, i.user.id);
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'vinculo.aprovar',
        alvo: aba,
        detalhes: { jogador: jogador.id },
      });
      await responder(i, {
        embeds: [
          embed('🔗 Vínculo aprovado', COR.sucesso).setDescription(
            `<@${jogador.id}> agora joga com **${seguro(aba)}**.`,
          ),
        ],
      });
      return;
    }

    // remover
    const removido = v.remover(i.guildId, jogador.id, aba);
    if (!removido) throw new ErroUsuario('Esse jogador não tem vínculo nem pedido com essa ficha.');
    s.dados.auditoria.registrar({
      guildId: i.guildId,
      usuarioId: i.user.id,
      acao: 'vinculo.remover',
      alvo: aba,
      detalhes: { jogador: jogador.id },
    });
    await responder(i, {
      embeds: [
        embed('Vínculo removido', COR.neutro).setDescription(
          `<@${jogador.id}> não está mais ligado a **${seguro(aba)}**.`,
        ),
      ],
    });
  },

  async autocompletar(i, s) {
    await sugerirPersonagens(i, s, false);
  },
};

export const guildaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('guilda')
    .setDescription('Mostra a guilda: membros e inventário')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('nome').setDescription('Aba da guilda').setAutocomplete(true))
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    await adiar(i);
    const g = await s.fichas(i.guildId).buscarGuilda(i.options.getString('nome') ?? undefined);
    const membros = g.membros.map(
      (m) => `• ${seguro(m.nome)}${m.cargo ? ` — _${seguro(m.cargo)}_` : ''}`,
    );
    const itens = g.inventario.map(
      (x) => `• ${seguro(x.nome)}${x.quantidade > 1 ? ` ×${x.quantidade}` : ''}`,
    );
    const e = embed(`🏰 Guilda ${seguro(g.nome)}`);
    for (const [n, b] of paginarLinhas(membros).slice(0, 3).entries()) {
      e.addFields({
        name: n === 0 ? `Membros (${g.membros.length})` : '​',
        value: b,
        inline: true,
      });
    }
    for (const [n, b] of paginarLinhas(itens).slice(0, 5).entries()) {
      e.addFields({
        name: n === 0 ? `Inventário (${g.inventario.length})` : '​',
        value: b,
        inline: true,
      });
    }
    if (!membros.length && !itens.length) e.setDescription('Nada encontrado nesta aba.');
    await responder(i, { embeds: [e] });
  },

  async autocompletar(i, s) {
    const termo = i.options.getFocused().toLowerCase();
    const guildas = await s.fichas(i.guildId).listarGuildas();
    await responderOpcoes(
      i,
      guildas.filter((g) => g.toLowerCase().includes(termo)),
    );
  },
};
