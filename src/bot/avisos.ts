import {
  PermissionFlagsBits,
  type ActionRowBuilder,
  type ButtonBuilder,
  type EmbedBuilder,
  type Guild,
} from 'discord.js';
import type { Servicos } from './servicos.ts';

export interface Aviso {
  embeds: EmbedBuilder[];
  components?: ActionRowBuilder<ButtonBuilder>[];
}

export const PERMISSOES_AVISO = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
] as const;

export async function avisarMestre(guild: Guild, s: Servicos, aviso: Aviso): Promise<boolean> {
  const canalId = s.dados.servidores.obter(guild.id)?.canalAvisos;
  if (canalId) {
    try {
      const canal = await guild.channels.fetch(canalId);
      if (canal?.isTextBased()) {
        await canal.send(aviso);
        return true;
      }
    } catch (erro) {
      s.log.warn('não consegui avisar no canal do mestre', { guild: guild.id, erro });
    }
  }
  return avisarPessoa(guild, s, guild.ownerId, { embeds: aviso.embeds });
}

export async function avisarPessoa(
  guild: Guild,
  s: Servicos,
  usuarioId: string,
  aviso: Aviso,
): Promise<boolean> {
  try {
    await guild.client.users.send(usuarioId, aviso);
    return true;
  } catch (erro) {
    s.log.warn('não consegui avisar por mensagem privada', { guild: guild.id, erro });
    return false;
  }
}
