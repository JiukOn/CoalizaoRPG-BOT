import {
  MessageFlags,
  PermissionFlagsBits,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
  type InteractionReplyOptions,
  type ModalSubmitInteraction,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import type { Vinculo } from '../storage/vinculos.ts';
import { chaveBusca } from '../core/text.ts';
import { ErroUsuario } from './erros.ts';
import { papelDe, type Papel } from './permissoes.ts';
import type { Servicos } from './servicos.ts';

export type Interacao = ChatInputCommandInteraction<'cached'>;
export type Autocompletar = AutocompleteInteraction<'cached'>;
export type Botao = ButtonInteraction<'cached'>;
export type Formulario = ModalSubmitInteraction<'cached'>;

export interface Comando {
  dados: RESTPostAPIChatInputApplicationCommandsJSONBody;
  executar(i: Interacao, s: Servicos): Promise<void>;
  autocompletar?(i: Autocompletar, s: Servicos): Promise<void>;
  /** Botões cujo `customId` começa com `${prefixo}|`. */
  botoes?: { prefixo: string; executar(i: Botao, s: Servicos): Promise<void> };
  /** Formulários (modais) cujo `customId` começa com `${prefixo}|`. */
  formularios?: { prefixo: string; executar(i: Formulario, s: Servicos): Promise<void> };
}

/** Separador de partes do customId dos botões. */
export const SEP = '|';

export const EFEMERO = { flags: MessageFlags.Ephemeral } as const satisfies InteractionReplyOptions;

export function papel(i: { member: GuildMember; guildId: string }, s: Servicos): Papel {
  return papelDe(
    {
      gerenciaServidor: i.member.permissions.has(PermissionFlagsBits.ManageGuild),
      cargos: new Set(i.member.roles.cache.keys()),
    },
    s.dados.servidores.obter(i.guildId),
  );
}

export function exigirMestre(i: { member: GuildMember; guildId: string }, s: Servicos): void {
  if (papel(i, s) !== 'mestre') throw new ErroUsuario('Só o mestre pode fazer isso.');
}

export function exigirJogador(i: { member: GuildMember; guildId: string }, s: Servicos): Papel {
  const p = papel(i, s);
  if (p === 'nenhum') {
    throw new ErroUsuario('Você precisa do cargo de jogador deste servidor para usar isso.');
  }
  return p;
}

/** Personagem em uso: o que o mestre assumiu (se assumiu) ou o ativo do jogador. */
export interface PersonagemEmUso {
  aba: string;
  /** O mestre está agindo como este personagem (`/mestre assumir`). */
  assumido: boolean;
}

export function personagemEmUso(
  i: { guildId: string; user: { id: string }; member: GuildMember },
  s: Servicos,
): PersonagemEmUso | undefined {
  const assumido = s.dados.assumidos.atual(i.guildId, i.user.id);
  if (assumido && papel(i, s) === 'mestre') return { aba: assumido.aba, assumido: true };
  const v: Vinculo | undefined = s.dados.vinculos.ativo(i.guildId, i.user.id);
  return v ? { aba: v.aba, assumido: false } : undefined;
}

/** Personagem em uso de quem chamou o comando, ou erro explicando como entrar. */
export function personagemAtivo(
  i: { guildId: string; user: { id: string }; member: GuildMember },
  s: Servicos,
): PersonagemEmUso {
  const p = personagemEmUso(i, s);
  if (!p) {
    throw new ErroUsuario(
      'Você ainda não está jogando com nenhum personagem. Use `/personagem entrar` com o código que o mestre passou, ou peça uma ficha com `/personagem pedir`.',
    );
  }
  return p;
}

/**
 * Resolve qual ficha um comando deve usar: a informada (para o mestre, qualquer uma; para o
 * jogador, só as dele) ou o personagem ativo.
 */
export async function resolverPersonagem(
  i: Interacao | Botao,
  s: Servicos,
  informado: string | null,
): Promise<string> {
  if (informado === null) return personagemAtivo(i, s).aba;
  exigirAcessoFicha(i, s, informado);
  const aba = await s.fichas(i.guildId).encontrarAba(informado);
  if (!aba) throw new ErroUsuario(`Não encontrei a ficha "${informado}" na planilha.`);
  return aba;
}

export function exigirAcessoFicha(
  i: Interacao | Botao | Autocompletar,
  s: Servicos,
  aba: string,
): void {
  if (papel(i, s) === 'mestre' || s.dados.vinculos.ehDono(i.guildId, i.user.id, aba)) return;
  throw new ErroUsuario(
    `Você só pode abrir as suas próprias fichas, e "${aba}" não está ligada à sua conta.`,
  );
}

export function filtrarNomes(nomes: readonly string[], termo: string): string[] {
  const chave = chaveBusca(termo);
  return nomes.filter((n) => chaveBusca(n).includes(chave));
}

/** Responde ao autocompletar com até 25 opções, sem estourar os limites do Discord. */
export async function responderOpcoes(i: Autocompletar, nomes: readonly string[]): Promise<void> {
  const unicos = [...new Set(nomes)].slice(0, 25);
  await i.respond(unicos.map((n) => ({ name: n.slice(0, 100), value: n.slice(0, 100) })));
}

/**
 * Responde a interação, usando `editReply` se ela já foi adiada com `deferReply`
 * (necessário quando a planilha pode demorar mais que os 3 s do Discord).
 */
export async function responder(
  i: Interacao | Botao | Formulario,
  conteudo: Omit<InteractionReplyOptions, 'flags'> & { privado?: boolean },
): Promise<void> {
  const { privado, ...resto } = conteudo;
  if (i.deferred || i.replied) {
    await i.editReply(resto);
  } else {
    await i.reply({ ...resto, ...(privado ? EFEMERO : {}) } as InteractionReplyOptions);
  }
}

/** Adia a resposta se ainda não foi adiada (antes de consultar a planilha). */
export async function adiar(i: Interacao, privado = false): Promise<void> {
  if (!i.deferred && !i.replied) await i.deferReply(privado ? EFEMERO : {});
}

const ESPERA_ANTES_DE_ADIAR_MS = 60;

async function terminaLogo(busca: Promise<unknown>): Promise<boolean> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const demora = new Promise<boolean>((r) => {
    relogio = setTimeout(() => {
      r(false);
    }, ESPERA_ANTES_DE_ADIAR_MS);
  });
  const fim = busca.then(
    () => true,
    () => true,
  );
  const logo = await Promise.race([fim, demora]);
  clearTimeout(relogio);
  return logo;
}

/**
 * Espera a busca e só adia a resposta se ela demorar. Com a ficha em cache, o comando responde
 * de uma vez, sem a ida e volta extra ao Discord.
 */
export async function aguardar<T>(
  i: Interacao | Botao,
  busca: Promise<T>,
  privado = false,
): Promise<T> {
  if (!(await terminaLogo(busca))) {
    if (i.isButton()) await i.deferUpdate();
    else await adiar(i, privado);
  }
  return busca;
}
