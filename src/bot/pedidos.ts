import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { chaveBusca } from '../core/text.ts';
import { avisarMestre } from './avisos.ts';
import { SEP, type Interacao } from './comando.ts';
import { LimiteUso } from './permissoes.ts';
import type { Servicos } from './servicos.ts';
import { COR, embed, seguro } from './visual.ts';

const limiteAvisos = new LimiteUso(3, 60 * 60_000);

export function botoesPedido(jogadorId: string, aba: string): ActionRowBuilder<ButtonBuilder>[] {
  const id = (acao: string) => ['vinculo', acao, jogadorId, aba].join(SEP);
  if (id('aprovar').length > 100) return [];
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(id('aprovar'))
        .setLabel('Aprovar')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(id('recusar'))
        .setLabel('Recusar')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

export async function pedirPersonagem(i: Interacao, s: Servicos, aba: string): Promise<boolean> {
  const repetido = s.dados.vinculos
    .pendentes(i.guildId)
    .some((v) => v.usuarioId === i.user.id && chaveBusca(v.aba) === chaveBusca(aba));
  s.dados.vinculos.solicitar(i.guildId, i.user.id, aba);
  if (repetido || limiteAvisos.usar(`${i.guildId}|${i.user.id}`) > 0) return false;
  return avisarMestre(i.guild, s, {
    embeds: [
      embed('📨 Pedido de personagem', COR.aviso)
        .setDescription(
          `<@${i.user.id}> (${seguro(i.member.displayName)}) quer jogar com **${seguro(aba)}** no servidor **${seguro(i.guild.name)}**.`,
        )
        .setFooter({ text: 'Também dá para responder com /vinculo aprovar ou /vinculo remover.' }),
    ],
    components: botoesPedido(i.user.id, aba),
  });
}
