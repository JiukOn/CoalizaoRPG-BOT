import type { EmbedBuilder } from 'discord.js';
import { personagemEmUso, responder, type Botao, type Interacao } from './comando.ts';
import { textoDoEmbed } from './embedNoChat.ts';
import type { Servicos } from './servicos.ts';
import { cortar } from './visual.ts';

const MAX_NOME = 150;
const MAX_ROLAGEM = 1500;

export function mostrarNaMesa(i: Interacao | Botao, s: Servicos, e: EmbedBuilder): void {
  const mesa = s.mesasVtt.doCanal(i.guildId, i.channelId);
  if (!mesa) return;
  const quem = personagemEmUso(i, s)?.aba ?? i.member.displayName;
  const { titulo, texto } = textoDoEmbed(e);
  const motivo = e.data.author?.name;
  mesa.ligacao.enviar({
    type: 'bot_rolou',
    quem: cortar(quem, MAX_NOME),
    texto: cortar(`**${titulo}${motivo ? `, para ${motivo}` : ''}**\n${texto}`, MAX_ROLAGEM),
  });
}

export async function responderRolagem(i: Interacao, s: Servicos, e: EmbedBuilder): Promise<void> {
  await responder(i, { embeds: [e] });
  mostrarNaMesa(i, s, e);
}
