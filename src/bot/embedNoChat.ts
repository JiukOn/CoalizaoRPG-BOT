import type { RespostaDoBot } from '@coalizao/compartilhado/mensagens.ts';
import type { EmbedBuilder } from 'discord.js';

export function paraOChat(texto: string): string {
  return texto
    .replace(/^#{1,6}\s+(.+)$/gm, (_, titulo: string) => `**${titulo.replace(/\*\*/g, '')}**`)
    .replace(/`([^`\n]+)`/g, '**$1**')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .replace(/\\([\\*_`~|>#[\]()-])/g, '$1');
}

export function textoDoEmbed(e: EmbedBuilder): Omit<RespostaDoBot, 'type' | 'pedido'> {
  const { title = '', description, fields = [], footer } = e.data;
  const campos = fields.map(({ name, value }) =>
    /[\p{L}\p{N}]/u.test(name) ? `**${name}:** ${value}` : value,
  );
  return {
    titulo: paraOChat(title),
    texto: paraOChat([description, ...campos].filter(Boolean).join('\n')),
    ...(footer?.text ? { rodape: footer.text } : {}),
  };
}
