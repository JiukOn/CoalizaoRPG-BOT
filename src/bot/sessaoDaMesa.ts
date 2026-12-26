import type { Acontecimento } from '@coalizao/compartilhado/mensagens.ts';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  LabelBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import type { SessaoVtt, TipoDeAcontecimento } from '../storage/sessoesVtt.ts';
import type { DesenhoDaSessao } from '../vtt/sessao.ts';
import { SEP } from './comando.ts';
import { caberNaMensagem, COR, cortar, embed, LIMITE, seguro } from './visual.ts';

export const PREFIXO_DA_MESA = 'mesa';
export const CAMPO_DA_HISTORIA = 'historia';
const MAX_HISTORIA = 4000;
const MAX_ACONTECIMENTOS = 3000;

const SINAL: Record<TipoDeAcontecimento, string> = {
  missao: '📜',
  documento: '✉️',
  cena: '🖼️',
  nivel: '⬆️',
  critico: '💥',
  queda: '💀',
  combate: '⚔️',
};

const segundos = (ms: number) => Math.floor(ms / 1000);

function duracao({ abertaEm, vistaEm }: SessaoVtt): string {
  const minutos = Math.max(1, Math.round((vistaEm - abertaEm) / 60_000));
  const horas = Math.floor(minutos / 60);
  if (!horas) return `${minutos} min`;
  return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
}

function botao(partes: readonly string[], rotulo: string, estilo: ButtonStyle) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId([PREFIXO_DA_MESA, ...partes].join(SEP))
      .setLabel(cortar(rotulo, 80))
      .setStyle(estilo),
  );
}

export function descreverAcontecimento({ tipo, titulo, texto }: Acontecimento): string {
  const citacao = texto
    ?.split('\n')
    .map((linha) => `> ${seguro(linha)}`)
    .join('\n');
  return [`${SINAL[tipo]} **${seguro(titulo)}**`, citacao].filter(Boolean).join('\n');
}

export const desenhoDaSessao: DesenhoDaSessao = {
  acontecimento: descreverAcontecimento,

  aviso: (mesa: MesaVtt) => ({
    embeds: [
      embed(`🟢 Mesa aberta: ${mesa.nome}`, COR.sucesso)
        .setDescription('O botão manda um link só seu, que já abre com o seu personagem.')
        .toJSON(),
    ],
    components: [botao(['entrar', mesa.mesa], 'Entrar na mesa', ButtonStyle.Primary).toJSON()],
  }),

  fim(mesa, sessao, { rolagens, acontecimentos }) {
    const numeros = [
      `**Quando:** <t:${segundos(sessao.abertaEm)}:D>, durante ${duracao(sessao)}`,
      ...(sessao.jogadores.length
        ? [`**Na mesa:** ${sessao.jogadores.map(seguro).join(', ')}`]
        : []),
      `**Rolagens públicas:** ${rolagens}`,
    ].join('\n');
    const linhas = acontecimentos.map((a) => `${SINAL[a.tipo]} ${seguro(a.titulo)}\n`);
    const visiveis = caberNaMensagem(linhas, MAX_ACONTECIMENTOS);
    return {
      embeds: [
        embed(`🌙 Fim da sessão: ${mesa.nome}`)
          .setDescription(
            cortar([numeros, visiveis.join('')].filter(Boolean).join('\n\n'), LIMITE.descricao),
          )
          .toJSON(),
      ],
      components: [
        botao(
          ['resumo', String(sessao.id)],
          'Contar o que aconteceu (mestre)',
          ButtonStyle.Secondary,
        ).toJSON(),
      ],
    };
  },

  historia: (mesa, sessao, texto) => ({
    embeds: [
      embed(`📖 O que aconteceu em ${mesa.nome}`)
        .setDescription(cortar(texto, LIMITE.descricao))
        .setTimestamp(sessao.abertaEm)
        .toJSON(),
    ],
  }),
};

export function formularioDaSessao({ id, texto }: SessaoVtt): ModalBuilder {
  const campo = new TextInputBuilder()
    .setCustomId(CAMPO_DA_HISTORIA)
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(MAX_HISTORIA)
    .setPlaceholder('O grupo chegou à cidade, encontrou...')
    .setRequired(false);
  if (texto) campo.setValue(texto);
  return new ModalBuilder()
    .setCustomId([PREFIXO_DA_MESA, 'resumo', String(id)].join(SEP))
    .setTitle('O que aconteceu na sessão')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Resumo para os jogadores')
        .setDescription('Vai para o canal e para o Oráculo. Sem segredos. Vazio apaga o anterior.')
        .setTextInputComponent(campo),
    );
}
