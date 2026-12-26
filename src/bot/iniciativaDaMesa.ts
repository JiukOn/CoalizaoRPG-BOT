import type {
  CombateDaMesa,
  CombateFeito,
  OrdemDeCombate,
} from '@coalizao/compartilhado/mensagens.ts';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { Atributo } from '../core/atributos.ts';
import { acharCombatente } from '../core/combate.ts';
import { limparTexto } from '../sheets/repositorio.ts';
import type { MesasVtt, MesaVtt } from '../storage/mesasVtt.ts';
import type { MesaDoCanal } from '../vtt/ligacoes.ts';
import {
  aguardar,
  EFEMERO,
  exigirJogador,
  exigirMestre,
  papel,
  personagemAtivo,
  responder,
  SEP,
  type Botao,
  type Interacao,
} from './comando.ts';
import { ErroUsuario } from './erros.ts';
import type { Servicos } from './servicos.ts';
import { COR, cortar, embed, LIMITE, seguro } from './visual.ts';

const SEM_COMBATE =
  'Não há combate no VTT agora. O mestre começa um pelo VTT ou com `/iniciativa iniciar`.';

function linhaDe(p: CombateDaMesa['participantes'][number], n: number, vez: number): string {
  const marca = n === vez ? '▶️' : `\`${String(n + 1).padStart(2)}\``;
  if (p.oculto) return `${marca} *Oculto*`;
  const linha = `${marca} **${seguro(p.nome)}**${p.resultado === undefined ? '' : `: ${p.resultado}`}`;
  if (!p.vida) return linha;
  return `${linha} · ${p.vida.atual > 0 ? '❤️' : '💔'} ${p.vida.atual} de ${p.vida.maxima}`;
}

function embedDoCombate(mesa: MesaVtt, combate: CombateDaMesa) {
  const atual = combate.participantes[combate.vez];
  return embed(`⚔️ ${seguro(mesa.nome)} · Rodada ${combate.rodada}`)
    .setDescription(
      cortar(
        combate.participantes.map((p, n) => linhaDe(p, n, combate.vez)).join('\n'),
        LIMITE.descricao,
      ),
    )
    .setFooter({ text: `${atual ? `Vez de ${atual.nome}. ` : ''}Combate do VTT` });
}

function botoes({ rodada, vez }: CombateDaMesa) {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(['iniciativa', 'proximo', rodada, vez, 'vtt'].join(SEP))
        .setLabel('Passar a vez')
        .setEmoji('⏭️')
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

export function painelDaMesa(
  mesa: MesaVtt,
  combate: CombateDaMesa | null,
  mesas: Pick<MesasVtt, 'quemEntrou'>,
  { chamar }: { chamar: boolean },
): object {
  if (!combate) {
    const fim = embed('🏁 Combate encerrado', COR.neutro).setDescription(
      `O combate da mesa **${seguro(mesa.nome)}** terminou.`,
    );
    return { content: '', embeds: [fim.toJSON()], components: [] };
  }
  const conta = combate.participantes[combate.vez]?.conta;
  const dono = conta && mesas.quemEntrou(mesa.mesa, conta)?.usuarioId;
  return {
    content: dono ? `<@${dono}>, é a sua vez.` : '',
    allowed_mentions: { parse: [], users: chamar && dono ? [dono] : [] },
    embeds: [embedDoCombate(mesa, combate).toJSON()],
    components: botoes(combate).map((linha) => linha.toJSON()),
  };
}

export async function mandar(
  i: Interacao | Botao,
  { ligacao }: MesaDoCanal,
  ordem: OrdemDeCombate,
  privado = true,
): Promise<CombateFeito> {
  const feito = await aguardar(i, ligacao.mandarNoCombate(ordem), privado);
  if (!feito) {
    throw new ErroUsuario(
      'O VTT não respondeu. Confira se a tela do Mestre está aberta e tente de novo.',
    );
  }
  if (feito.falhou) throw new ErroUsuario(seguro(feito.texto));
  return feito;
}

export async function passarNaMesa(
  i: Botao,
  s: Servicos,
  rodada: number,
  vez: number,
): Promise<void> {
  if (papel(i, s) !== 'mestre') throw new ErroUsuario('Só o mestre passa a vez.');
  const mesa = s.mesasVtt.doCanal(i.guildId, i.channelId);
  if (!mesa) throw new ErroUsuario('A mesa do VTT está fechada, e este combate era de lá.');
  await i.deferUpdate();
  const feito = await mesa.ligacao.mandarNoCombate({ acao: 'proximo', rodada, vez });
  if (feito && !feito.falhou) return;
  await i.followUp({
    content: feito ? seguro(feito.texto) : 'O VTT não respondeu. Tente de novo.',
    ...EFEMERO,
  });
}

export async function defesaNaMesa(
  i: Interacao,
  mesa: MesaDoCanal,
  alvo: string,
  atributo: Atributo,
): Promise<number | undefined> {
  if (atributo !== 'DEX' && atributo !== 'FRC' && atributo !== 'RES') return undefined;
  return (await mandar(i, mesa, { acao: 'defesa', alvo, atributo }, false)).valor;
}

function acharNaMesa({ participantes }: CombateDaMesa, nome: string) {
  return acharCombatente(
    participantes.filter((p) => !p.oculto),
    nome,
  );
}

function lerOrdem(i: Interacao, sub: string, combate: CombateDaMesa): OrdemDeCombate {
  const alvo = () => i.options.getString('alvo', true);
  switch (sub) {
    case 'encerrar':
      return { acao: 'encerrar' };
    case 'proximo':
      return { acao: 'proximo', rodada: combate.rodada, vez: combate.vez };
    case 'remover':
      return { acao: 'remover', alvo: i.options.getString('nome', true) };
    case 'cura':
      return { acao: 'cura', alvo: alvo(), valor: i.options.getInteger('valor', true) };
    case 'dano': {
      const defesa = i.options.getInteger('defesa');
      return {
        acao: 'dano',
        alvo: alvo(),
        valor: i.options.getInteger('valor', true),
        tipo: i.options.getString('tipo', true) as 'fisico' | 'energetico' | 'direto',
        ...(defesa === null ? {} : { defesa }),
      };
    }
    case 'efeito':
      return {
        acao: 'efeito',
        alvo: alvo(),
        efeito: cortar(limparTexto(i.options.getString('efeito', true)), 60),
        turnos: i.options.getInteger('turnos'),
        remover: i.options.getBoolean('remover') ?? false,
      };
    default:
      throw new ErroUsuario(
        'Com a mesa do VTT aberta, coloque os inimigos no mapa e clique em **Incluir na ordem**, no painel Iniciativa.',
      );
  }
}

const TITULOS: Record<string, string> = {
  dano: '💥 Dano',
  cura: '💚 Cura',
  efeito: '✨ Efeito',
};

export async function usarNaMesa(
  i: Interacao,
  s: Servicos,
  mesa: MesaDoCanal,
  sub: string,
): Promise<void> {
  const { combate } = mesa;
  const contar = async (feito: CombateFeito, privado = true) => {
    const texto = cortar(seguro(feito.texto), LIMITE.descricao);
    await responder(i, {
      privado,
      embeds: [embed(TITULOS[sub] ?? '⚔️ Combate do VTT').setDescription(texto)],
    });
  };

  if (sub === 'iniciar') {
    exigirMestre(i, s);
    if (i.options.getString('inimigos')) {
      throw new ErroUsuario(
        'Com a mesa do VTT aberta, os inimigos vêm do mapa. Coloque todos lá e use `/iniciativa iniciar` sem a lista.',
      );
    }
    return contar(await mandar(i, mesa, { acao: 'iniciar' }));
  }
  if (!combate) throw new ErroUsuario(SEM_COMBATE);
  if (sub === 'ver' && !i.options.getBoolean('detalhes')) {
    return responder(i, {
      embeds: [embedDoCombate(mesa.mesa, combate)],
      components: botoes(combate),
    });
  }
  if (sub === 'entrar') {
    exigirJogador(i, s);
    return contar(await mandar(i, mesa, { acao: 'entrar', alvo: personagemAtivo(i, s).aba }));
  }
  exigirMestre(i, s);
  if (sub === 'ver') return contar(await mandar(i, mesa, { acao: 'detalhes' }));
  const ordem = lerOrdem(i, sub, combate);
  const alvo = 'alvo' in ordem && sub !== 'remover' ? acharNaMesa(combate, ordem.alvo) : undefined;
  const privado = !alvo?.heroi;
  await contar(await mandar(i, mesa, ordem, privado), privado);
}
