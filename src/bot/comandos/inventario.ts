import {
  InteractionContextType,
  SlashCommandBuilder,
  type SlashCommandStringOption,
  type SlashCommandSubcommandBuilder,
} from 'discord.js';
import {
  adicionarItem,
  equiparItem,
  guardarItem,
  removerItem,
  type ItemAlterado,
} from '../../sheets/edicoes.ts';
import { NOME_SLOT, SLOTS_EQUIPAMENTO, type SlotEquipamento } from '../../sheets/layout.ts';
import { limparTexto } from '../../sheets/repositorio.ts';
import {
  adiar,
  exigirAcessoFicha,
  exigirJogador,
  exigirMestre,
  filtrarNomes,
  personagemEmUso,
  resolverPersonagem,
  responder,
  responderOpcoes,
  type Autocompletar,
  type Comando,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import type { Servicos } from '../servicos.ts';
import { COR, embed, seguro } from '../visual.ts';
import { sugerirPersonagens } from './ficha.ts';

const personagem = (o: SlashCommandStringOption) =>
  o
    .setName('personagem')
    .setDescription('De quem é o inventário (se vazio, o personagem ativo)')
    .setAutocomplete(true);

const item = (descricao: string) => (o: SlashCommandStringOption) =>
  o
    .setName('item')
    .setDescription(descricao)
    .setRequired(true)
    .setMaxLength(100)
    .setAutocomplete(true);

const espaco = (o: SlashCommandStringOption) =>
  o
    .setName('espaço')
    .setDescription('Parte do corpo')
    .setRequired(true)
    .addChoices(...SLOTS_EQUIPAMENTO.map((s) => ({ name: NOME_SLOT[s], value: s })));

const quantidade = (sc: SlashCommandSubcommandBuilder) =>
  sc.addIntegerOption((o) =>
    o
      .setName('quantidade')
      .setDescription('Quantos (se vazio, 1)')
      .setMinValue(1)
      .setMaxValue(100_000),
  );

function restante(r: ItemAlterado): string {
  if (r.total === 0) return 'Não sobrou nenhum.';
  return r.total === 1 ? 'Agora há 1 no inventário.' : `Agora há ${r.total} no inventário.`;
}

async function sugerirItens(i: Autocompletar, s: Servicos): Promise<void> {
  const termo = i.options.getFocused();
  if (i.options.getSubcommand() === 'adicionar') {
    await responderOpcoes(
      i,
      s.catalogo.itens.sugerir(termo).map((x) => x.nome),
    );
    return;
  }
  const aba = i.options.getString('personagem') ?? personagemEmUso(i, s)?.aba;
  if (!aba) {
    await i.respond([]);
    return;
  }
  exigirAcessoFicha(i, s, aba);
  const ficha = await s.fichas(i.guildId).buscarFicha(aba);
  await responderOpcoes(
    i,
    filtrarNomes(
      ficha.inventario.map((x) => x.nome),
      termo,
    ),
  );
}

export const inventarioCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('inventario')
    .setDescription('Usa, equipa e guarda itens da ficha')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      quantidade(
        sc
          .setName('usar')
          .setDescription('Gasta ou descarta um item do inventário')
          .addStringOption(item('Item do inventário')),
      ).addStringOption(personagem),
    )
    .addSubcommand((sc) =>
      sc
        .setName('equipar')
        .setDescription('Passa um item do inventário para o corpo')
        .addStringOption(item('Item do inventário'))
        .addStringOption(espaco)
        .addStringOption(personagem),
    )
    .addSubcommand((sc) =>
      sc
        .setName('guardar')
        .setDescription('Tira um item do corpo e põe no inventário')
        .addStringOption(espaco)
        .addStringOption(personagem),
    )
    .addSubcommand((sc) =>
      quantidade(
        sc
          .setName('adicionar')
          .setDescription('Só o mestre: põe um item no inventário de um personagem')
          .addStringOption(item('Item do catálogo ou qualquer nome')),
      ).addStringOption(personagem),
    )
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    const sub = i.options.getSubcommand();
    if (sub === 'adicionar') exigirMestre(i, s);
    await adiar(i, true);
    const aba = await resolverPersonagem(i, s, i.options.getString('personagem'));
    const repo = s.fichas(i.guildId);
    const registrar = (detalhes: Record<string, unknown>) => {
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: `inventario.${sub}`,
        alvo: aba,
        detalhes,
      });
    };
    let titulo: string;
    let texto: string;
    if (sub === 'equipar' || sub === 'guardar') {
      const slot = i.options.getString('espaço', true) as SlotEquipamento;
      if (!SLOTS_EQUIPAMENTO.includes(slot)) {
        throw new ErroUsuario('Esse espaço não existe na ficha. Escolha um da lista.');
      }
      const nomeItem = sub === 'equipar' ? limparTexto(i.options.getString('item', true)) : '';
      const r = await repo.alterar(aba, (g) =>
        sub === 'equipar' ? equiparItem(g, nomeItem, slot) : guardarItem(g, slot),
      );
      registrar({ item: r.nome, espaco: slot });
      titulo = sub === 'equipar' ? '🛡️ Item equipado' : '🎒 Item guardado';
      texto =
        sub === 'equipar'
          ? `**${seguro(r.nome)}** agora está em **${NOME_SLOT[slot]}**.\nSe o item muda algum atributo, peça ao mestre para ajustar a ficha.`
          : `**${seguro(r.nome)}** saiu de **${NOME_SLOT[slot]}** e foi para o inventário.\nSe o item mudava algum atributo, peça ao mestre para ajustar a ficha.`;
    } else {
      const nomeItem = limparTexto(i.options.getString('item', true));
      const n = i.options.getInteger('quantidade') ?? 1;
      const r = await repo.alterar(aba, (g) =>
        sub === 'adicionar' ? adicionarItem(g, nomeItem, n) : removerItem(g, nomeItem, n),
      );
      registrar({ item: r.nome, quantidade: r.quantidade });
      titulo = sub === 'adicionar' ? '🎁 Item adicionado' : '🎒 Item usado';
      texto = `**${seguro(r.nome)}** ×${r.quantidade}. ${restante(r)}`;
    }
    await responder(i, {
      embeds: [
        embed(titulo, COR.sucesso)
          .setDescription(texto)
          .setFooter({ text: `Ficha de ${aba}` }),
      ],
    });
  },

  async autocompletar(i, s) {
    if (i.options.getFocused(true).name === 'personagem') return sugerirPersonagens(i, s);
    return sugerirItens(i, s);
  },
};
