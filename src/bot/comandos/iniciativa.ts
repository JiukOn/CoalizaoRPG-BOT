import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  InteractionContextType,
  SlashCommandBuilder,
  type SlashCommandIntegerOption,
  type SlashCommandStringOption,
} from 'discord.js';
import { ATRIBUTOS, type Atributo } from '../../core/atributos.ts';
import {
  acharCombatente,
  ANTES_DO_PRIMEIRO_TURNO,
  curar,
  ferir,
  MAXIMO_EFEITOS,
  passarVez,
  porEfeito,
  posicaoDaVez,
  reducaoDe,
  tirarCombatente,
  tirarEfeito,
  type Combate,
  type Combatente,
  type TipoDano,
} from '../../core/combate.ts';
import { lerParticipantes, MAXIMO_PARTICIPANTES, numerarRepetidos } from '../../core/iniciativa.ts';
import { ordenarIniciativa, rolarIniciativa } from '../../core/testes.ts';
import { limparTexto } from '../../sheets/repositorio.ts';
import { combateDoCanal, combatenteOuErro, mesaDoCombate, sugerirCombatentes } from '../combate.ts';
import { passarNaMesa, usarNaMesa } from '../iniciativaDaMesa.ts';
import {
  aguardar,
  exigirJogador,
  exigirMestre,
  filtrarNomes,
  papel,
  personagemAtivo,
  responder,
  responderOpcoes,
  SEP,
  type Botao,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import type { Servicos } from '../servicos.ts';
import { COR, cortar, embed, LIMITE, seguro, sinal } from '../visual.ts';

type Ordem = Pick<Combate, 'participantes' | 'turno'>;

const textoEfeitos = (p: Combatente) =>
  (p.efeitos ?? [])
    .map((e) => seguro(e.nome) + (e.turnos === null ? '' : ` (${e.turnos})`))
    .join(', ');

export function textoIniciativa(estado: Ordem, detalhes = false): string {
  const linhas = estado.participantes.map((p, n) => {
    const marca = n === posicaoDaVez(estado.turno) ? '▶️' : `\`${String(n + 1).padStart(2)}\``;
    const conta = p.inimigo && !detalhes ? '' : ` *(d20 ${p.rolagem} ${sinal(p.bonus)})*`;
    const partes = [`${marca} **${seguro(p.nome)}**: ${p.resultado}${conta}`];
    if (p.dano && (detalhes || !p.inimigo)) {
      const caiu = detalhes && p.vida !== undefined && p.dano >= p.vida;
      partes.push(
        `${caiu ? '☠️' : '💥'} ${p.dano}${detalhes && p.vida !== undefined ? ` de ${p.vida}` : ''}`,
      );
    } else if (detalhes && p.vida !== undefined) partes.push(`❤️ ${p.vida}`);
    if (detalhes && p.defesas) {
      const defesas = ATRIBUTOS.flatMap((a) => {
        const bonus = p.defesas?.[a];
        return bonus === undefined ? [] : [`${a} ${sinal(bonus)}`];
      });
      if (defesas.length) partes.push(defesas.join(', '));
    }
    const efeitos = textoEfeitos(p);
    if (efeitos) partes.push(`✨ ${efeitos}`);
    return partes.join(' · ');
  });
  return cortar(linhas.join('\n'), LIMITE.descricao);
}

function botoesIniciativa(estado: Combate): ActionRowBuilder<ButtonBuilder>[] {
  const linha = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(['iniciativa', 'entrar'].join(SEP))
      .setLabel('Entrar')
      .setEmoji('🎲')
      .setStyle(ButtonStyle.Secondary),
  );
  if (estado.participantes.length) {
    linha.addComponents(
      new ButtonBuilder()
        .setCustomId(['iniciativa', 'proximo', estado.rodada, posicaoDaVez(estado.turno)].join(SEP))
        .setLabel('Passar a vez')
        .setEmoji('⏭️')
        .setStyle(ButtonStyle.Primary),
    );
  }
  return [linha];
}

function painel(estado: Combate, titulo: string, o: { extra?: string[]; chamar?: boolean } = {}) {
  const atual = estado.participantes[posicaoDaVez(estado.turno)];
  const dono = o.chamar ? atual?.usuarioId : undefined;
  const lista = textoIniciativa(estado) || 'Ninguém na iniciativa ainda.';
  return {
    ...(dono ? { content: `<@${dono}>, é a sua vez.`, allowedMentions: { users: [dono] } } : {}),
    embeds: [
      embed(`⚔️ ${titulo}`)
        .setDescription(cortar([lista, ...(o.extra ?? [])].join('\n'), LIMITE.descricao))
        .setFooter({
          text: atual
            ? `Vez de ${atual.nome}`
            : 'Jogadores entram pelo botão; o mestre coloca inimigos com /iniciativa inimigo',
        }),
    ],
    components: botoesIniciativa(estado),
  };
}

const mostrar = (i: Interacao, ...p: Parameters<typeof painel>) => responder(i, painel(...p));

export function estaNaIniciativa(estado: Pick<Combate, 'participantes'>, nome: string): boolean {
  return acharCombatente(estado.participantes, nome) !== undefined;
}

function inserir(estado: Combate, novos: Combatente[]): Combate {
  const daVez = estado.participantes[estado.turno];
  if (estado.participantes.length + novos.length > MAXIMO_PARTICIPANTES) {
    throw new ErroUsuario(`A iniciativa aceita no máximo ${MAXIMO_PARTICIPANTES} participantes.`);
  }
  const participantes: Combatente[] = ordenarIniciativa([
    ...estado.participantes,
    ...numerarRepetidos(novos, estado.participantes),
  ]);
  const turno = daVez ? participantes.indexOf(daVez) : ANTES_DO_PRIMEIRO_TURNO;
  return { participantes, turno, rodada: estado.rodada };
}

function lerInimigos(texto: string): Combatente[] {
  const lista = lerParticipantes(texto);
  if (!lista) {
    throw new ErroUsuario(
      'Não entendi a lista. Separe os nomes por vírgula e coloque o bônus depois do nome, como `Lobo +2, Goblin +1, Orc`.',
    );
  }
  return lista.map((p) => ({ ...rolarIniciativa(p), inimigo: true, defesas: { DEX: p.bonus } }));
}

function novoInimigo(i: Interacao): Combatente[] {
  const nome = limparTexto(i.options.getString('nome', true));
  const bonus = i.options.getInteger('destreza') ?? 0;
  const forca = i.options.getInteger('força');
  const resiliencia = i.options.getInteger('resiliência');
  const vida = i.options.getInteger('vida');
  const defesas: Partial<Record<Atributo, number>> = { DEX: bonus };
  if (forca !== null) defesas.FRC = forca;
  if (resiliencia !== null) defesas.RES = resiliencia;
  return Array.from({ length: i.options.getInteger('quantidade') ?? 1 }, () => ({
    ...rolarIniciativa({ nome, bonus }),
    inimigo: true,
    defesas,
    ...(vida === null ? {} : { vida }),
  }));
}

async function entrar(i: Interacao | Botao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const v = personagemAtivo(i, s);
  combateDoCanal(i, s);
  const ficha = await aguardar(i, s.fichas(i.guildId).buscarFicha(v.aba));
  const nome = ficha.apelido ?? ficha.nome ?? ficha.aba;
  const estado = combateDoCanal(i, s);
  if (estaNaIniciativa(estado, nome)) {
    throw new ErroUsuario(
      `${nome} já está na iniciativa. Para rolar de novo, peça ao mestre para tirar você com /iniciativa remover.`,
    );
  }
  const { DEX, FRC, RES } = ficha.atributos;
  const entrada: Combatente = {
    ...rolarIniciativa({ nome, bonus: DEX.bonus }),
    usuarioId: i.user.id,
    defesas: { DEX: DEX.bonus, FRC: FRC.bonus, RES: RES.bonus },
  };
  const novo = inserir(estado, [entrada]);
  s.dados.iniciativas.salvar(i.guildId, i.channelId, novo);
  const conteudo = painel(novo, `${nome} entrou com ${entrada.resultado}`);
  if (i.isButton() && !i.deferred) await i.update(conteudo);
  else await responder(i, conteudo);
}

function avancar(i: Interacao | Botao, s: Servicos, estado: Combate) {
  if (estado.participantes.length === 0) {
    throw new ErroUsuario(
      'Ninguém entrou na iniciativa ainda. Os jogadores entram com `/iniciativa entrar` e o mestre coloca inimigos com `/iniciativa inimigo`.',
    );
  }
  const { combate, novaRodada, acabaram } = passarVez(estado);
  s.dados.iniciativas.salvar(i.guildId, i.channelId, combate);
  return painel(
    combate,
    novaRodada ? `Rodada ${combate.rodada}` : `Próximo turno · Rodada ${combate.rodada}`,
    {
      chamar: true,
      extra: acabaram.map((a) => `⏳ ${seguro(a.efeito)} acabou em **${seguro(a.nome)}**.`),
    },
  );
}

async function clicar(i: Botao, s: Servicos): Promise<void> {
  const [, acao, rodada, turno, onde] = i.customId.split(SEP);
  if (onde === 'vtt') return passarNaMesa(i, s, Number(rodada), Number(turno));
  if (acao === 'entrar') return entrar(i, s);
  if (acao !== 'proximo') return;
  if (papel(i, s) !== 'mestre') throw new ErroUsuario('Só o mestre passa a vez.');
  const estado = combateDoCanal(i, s);
  if (estado.rodada !== Number(rodada) || posicaoDaVez(estado.turno) !== Number(turno)) {
    throw new ErroUsuario(
      'A ordem já mudou desde esta mensagem. Use o botão da mais recente ou `/iniciativa proximo`.',
    );
  }
  const conteudo = avancar(i, s, estado);
  await i.update({ components: [] });
  await i.followUp(conteudo);
}

async function anotarDano(i: Interacao, s: Servicos): Promise<void> {
  const estado = combateDoCanal(i, s);
  const alvo = combatenteOuErro(estado, i.options.getString('alvo', true));
  const tipo = i.options.getString('tipo', true) as TipoDano;
  const valor = i.options.getInteger('valor', true);
  const reducao = i.options.getInteger('defesa') ?? reducaoDe(alvo, tipo);
  if (reducao === null) {
    throw new ErroUsuario(
      `Não sei a defesa de ${alvo.nome}. Preencha o campo \`defesa\` ou use o tipo direto, com o dano já reduzido.`,
    );
  }
  const r = ferir(estado, alvo, valor, reducao);
  s.dados.iniciativas.salvar(i.guildId, i.channelId, r.combate);
  const linhas = [`**${seguro(alvo.nome)}** sofreu **${r.sofrido}** de dano.`];
  if (alvo.inimigo) {
    linhas.push(
      `Dano rolado: ${valor}. Defesa: ${reducao}. Total no combate: ${r.total}${alvo.vida === undefined ? '' : ` de ${alvo.vida}`}.`,
    );
    if (r.caiu) linhas.push('A vida dele acabou. Para tirar da ordem, use `/iniciativa remover`.');
    linhas.push('Só você vê esta mensagem.');
  } else linhas.push(`Total no combate: ${r.total}.`);
  await responder(i, {
    privado: alvo.inimigo === true,
    embeds: [embed('💥 Dano', COR.falha).setDescription(linhas.join('\n'))],
  });
}

async function anotarCura(i: Interacao, s: Servicos): Promise<void> {
  const estado = combateDoCanal(i, s);
  const alvo = combatenteOuErro(estado, i.options.getString('alvo', true));
  const { nome } = alvo;
  const r = curar(estado, alvo, i.options.getInteger('valor', true));
  s.dados.iniciativas.salvar(i.guildId, i.channelId, r.combate);
  await responder(i, {
    privado: alvo.inimigo === true,
    embeds: [
      embed('💚 Cura', COR.sucesso).setDescription(
        `**${seguro(nome)}** recuperou **${r.curado}**. Dano que resta: ${r.total}.`,
      ),
    ],
  });
}

async function anotarEfeito(i: Interacao, s: Servicos): Promise<void> {
  const estado = combateDoCanal(i, s);
  const alvo = combatenteOuErro(estado, i.options.getString('alvo', true));
  const { nome } = alvo;
  const pedido = cortar(limparTexto(i.options.getString('efeito', true)), 60);
  const efeito = s.catalogo.efeitos.exato(pedido)?.nome ?? pedido;
  const turnos = i.options.getInteger('turnos');
  const remover = i.options.getBoolean('remover') ?? false;
  const novo = remover
    ? tirarEfeito(estado, alvo, efeito)
    : porEfeito(estado, alvo, efeito, turnos);
  if (!novo) {
    throw new ErroUsuario(
      remover
        ? `${nome} não está com ${efeito}.`
        : `${nome} já tem ${MAXIMO_EFEITOS} efeitos. Tire um antes.`,
    );
  }
  s.dados.iniciativas.salvar(i.guildId, i.channelId, novo);
  const duracao =
    turnos === null
      ? 'Dura até o mestre tirar.'
      : `Acaba no fim ${turnos === 1 ? 'do próximo turno' : `de ${turnos} turnos`} de quem está com ele.`;
  await responder(i, {
    embeds: [
      embed(remover ? '✨ Efeito encerrado' : '✨ Efeito aplicado', COR.aviso).setDescription(
        remover
          ? `**${seguro(nome)}** não está mais com **${seguro(efeito)}**.`
          : `**${seguro(nome)}** está com **${seguro(efeito)}**. ${duracao}\nPara ler o que ele faz, use \`/efeito\`.`,
      ),
    ],
  });
}

function resumoFinal(estado: Combate): string {
  const linhas = estado.participantes
    .filter((p) => !p.inimigo && ((p.dano ?? 0) > 0 || p.efeitos?.length))
    .map((p) => {
      const partes = [...(p.dano ? [`${p.dano} de dano`] : []), textoEfeitos(p)].filter(Boolean);
      return `• **${seguro(p.nome)}:** ${partes.join(', ')}`;
    });
  const inicio = `O combate durou ${estado.rodada === 1 ? '1 rodada' : `${estado.rodada} rodadas`}.`;
  if (!linhas.length) return inicio;
  return cortar(
    `${inicio}\n\n**Como cada um saiu**\n${linhas.join('\n')}\n\nNada disso foi para as fichas. O que continuar valendo, o mestre anota nelas.`,
    LIMITE.descricao,
  );
}

const alvo = (o: SlashCommandStringOption) =>
  o
    .setName('alvo')
    .setDescription('Quem, como aparece na iniciativa')
    .setRequired(true)
    .setAutocomplete(true);

const bonus = (nome: string, descricao: string) => (o: SlashCommandIntegerOption) =>
  o.setName(nome).setDescription(descricao).setMinValue(-50).setMaxValue(99);

export const iniciativaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('iniciativa')
    .setDescription('Controla os turnos, o dano e os efeitos do combate neste canal')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('iniciar')
        .setDescription('Só o mestre: começa um combate novo neste canal')
        .addStringOption((o) =>
          o
            .setName('inimigos')
            .setDescription('Inimigos e seus bônus de Destreza, como: Lobo +2, Goblin +1, Orc')
            .setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('entrar')
        .setDescription('Rola a iniciativa do seu personagem (d20 mais o bônus de Destreza)'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('adicionar')
        .setDescription('Só o mestre: coloca mais participantes no combate')
        .addStringOption((o) =>
          o
            .setName('participantes')
            .setDescription('Nomes e bônus separados por vírgula, como: Lobo +2, Goblin +1')
            .setRequired(true)
            .setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('inimigo')
        .setDescription('Só o mestre: coloca um inimigo com defesa e vida escondidas')
        .addStringOption((o) =>
          o.setName('nome').setDescription('Nome do inimigo').setRequired(true).setMaxLength(40),
        )
        .addIntegerOption(bonus('destreza', 'Bônus de Destreza (se vazio, 0)'))
        .addIntegerOption(bonus('força', 'Bônus de Força, a defesa contra ataque físico'))
        .addIntegerOption(
          bonus('resiliência', 'Bônus de Resiliência, a defesa contra ataque energético'),
        )
        .addIntegerOption((o) =>
          o
            .setName('vida')
            .setDescription('Quanto dano ele aguenta')
            .setMinValue(1)
            .setMaxValue(100_000),
        )
        .addIntegerOption((o) =>
          o
            .setName('quantidade')
            .setDescription('Quantos iguais (se vazio, 1)')
            .setMinValue(1)
            .setMaxValue(10),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('dano')
        .setDescription('Só o mestre: anota o dano e desconta a defesa do alvo')
        .addStringOption(alvo)
        .addIntegerOption((o) =>
          o
            .setName('valor')
            .setDescription('Dano rolado')
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(100_000),
        )
        .addStringOption((o) =>
          o
            .setName('tipo')
            .setDescription('Define qual defesa reduz o dano')
            .setRequired(true)
            .addChoices(
              { name: 'Físico (reduz com Força)', value: 'fisico' },
              { name: 'Energético (reduz com Resiliência)', value: 'energetico' },
              { name: 'Direto (não reduz)', value: 'direto' },
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName('defesa')
            .setDescription('Quanto reduzir, se não for o bônus inteiro do alvo')
            .setMinValue(0)
            .setMaxValue(100_000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('cura')
        .setDescription('Só o mestre: diminui o dano anotado de alguém')
        .addStringOption(alvo)
        .addIntegerOption((o) =>
          o
            .setName('valor')
            .setDescription('Quanto recupera')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(100_000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('efeito')
        .setDescription('Só o mestre: põe ou tira um efeito, com contagem de turnos')
        .addStringOption(alvo)
        .addStringOption((o) =>
          o
            .setName('efeito')
            .setDescription('Efeito da lista ou qualquer nome')
            .setRequired(true)
            .setMaxLength(60)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('turnos')
            .setDescription('Quantos turnos do alvo ele dura (se vazio, até você tirar)')
            .setMinValue(1)
            .setMaxValue(100),
        )
        .addBooleanOption((o) => o.setName('remover').setDescription('Tira o efeito')),
    )
    .addSubcommand((sc) =>
      sc
        .setName('remover')
        .setDescription('Só o mestre: tira alguém da ordem de combate')
        .addStringOption((o) =>
          o
            .setName('nome')
            .setDescription('Nome como aparece na iniciativa')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('proximo').setDescription('Só o mestre: passa a vez e chama quem é o próximo'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('ver')
        .setDescription('Mostra a ordem de combate e de quem é a vez')
        .addBooleanOption((o) =>
          o
            .setName('detalhes')
            .setDescription('Só o mestre: mostra em particular a vida e a defesa dos inimigos'),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('encerrar').setDescription('Só o mestre: termina o combate deste canal'),
    )
    .toJSON(),

  async executar(i, s) {
    const sub = i.options.getSubcommand();
    const mesa = mesaDoCombate(i, s);
    if (mesa) return usarNaMesa(i, s, mesa, sub);
    const salvar = (c: Combate) => {
      s.dados.iniciativas.salvar(i.guildId, i.channelId, c);
    };
    const titulo = (c: Combate) => `Iniciativa · Rodada ${c.rodada}`;

    if (sub === 'ver') {
      const estado = combateDoCanal(i, s);
      if (!i.options.getBoolean('detalhes')) return mostrar(i, estado, titulo(estado));
      exigirMestre(i, s);
      return responder(i, {
        privado: true,
        embeds: [
          embed(`🛡️ ${titulo(estado)}`)
            .setDescription(textoIniciativa(estado, true) || 'Ninguém na iniciativa ainda.')
            .setFooter({ text: 'Só você vê esta mensagem.' }),
        ],
      });
    }
    if (sub === 'entrar') return entrar(i, s);

    exigirMestre(i, s);
    if (sub === 'dano') return anotarDano(i, s);
    if (sub === 'cura') return anotarCura(i, s);
    if (sub === 'efeito') return anotarEfeito(i, s);

    if (sub === 'iniciar') {
      const aberto = s.dados.iniciativas.obter(i.guildId, i.channelId);
      if (aberto?.participantes.length) {
        throw new ErroUsuario(
          `Já há um combate neste canal, na rodada ${aberto.rodada}. Termine com \`/iniciativa encerrar\` antes de começar outro.`,
        );
      }
      const texto = i.options.getString('inimigos');
      const vazio = { participantes: [], turno: ANTES_DO_PRIMEIRO_TURNO, rodada: 1 };
      const novo = texto ? inserir(vazio, lerInimigos(texto)) : vazio;
      salvar(novo);
      return mostrar(i, novo, 'Combate iniciado. Jogadores, cliquem em Entrar');
    }

    if (sub === 'adicionar') {
      const novo = inserir(
        combateDoCanal(i, s),
        lerInimigos(i.options.getString('participantes', true)),
      );
      salvar(novo);
      return mostrar(i, novo, 'Iniciativa atualizada');
    }

    if (sub === 'inimigo') {
      const antes = combateDoCanal(i, s);
      const novo = inserir(antes, novoInimigo(i));
      salvar(novo);
      const participantes = novo.participantes.filter((p) => !antes.participantes.includes(p));
      return responder(i, {
        privado: true,
        embeds: [
          embed('👹 Inimigo na iniciativa', COR.sucesso)
            .setDescription(
              `${textoIniciativa({ participantes, turno: participantes.length }, true)}\n\nOs jogadores veem só o nome e a posição, em \`/iniciativa ver\`.`,
            )
            .setFooter({ text: 'Só você vê esta mensagem.' }),
        ],
      });
    }

    if (sub === 'remover') {
      const estado = combateDoCanal(i, s);
      const saindo = combatenteOuErro(estado, i.options.getString('nome', true));
      const novo = tirarCombatente(estado, saindo);
      salvar(novo);
      return mostrar(i, novo, 'Iniciativa atualizada', {
        chamar: estado.participantes[estado.turno] === saindo,
      });
    }

    if (sub === 'proximo') return responder(i, avancar(i, s, combateDoCanal(i, s)));

    if (sub === 'encerrar') {
      const estado = combateDoCanal(i, s);
      s.dados.iniciativas.encerrar(i.guildId, i.channelId);
      return responder(i, {
        embeds: [embed('🏁 Combate encerrado', COR.neutro).setDescription(resumoFinal(estado))],
      });
    }
  },

  botoes: { prefixo: 'iniciativa', executar: clicar },

  async autocompletar(i, s) {
    const { name, value } = i.options.getFocused(true);
    if (name !== 'efeito') return sugerirCombatentes(i, s);
    const estado = i.channelId ? s.dados.iniciativas.obter(i.guildId, i.channelId) : undefined;
    const quem = acharCombatente(estado?.participantes ?? [], i.options.getString('alvo') ?? '');
    const nomes = i.options.getBoolean('remover')
      ? filtrarNomes(
          (quem?.efeitos ?? []).map((e) => e.nome),
          value,
        )
      : s.catalogo.efeitos.sugerir(value).map((e) => e.nome);
    await responderOpcoes(i, nomes);
  },
};
