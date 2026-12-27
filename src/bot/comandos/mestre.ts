import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  InteractionContextType,
  LabelBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { ATRIBUTOS, NOME_ATRIBUTO, ehAtributo, type Atributo } from '../../core/atributos.ts';
import type { Modo } from '../../core/dados.ts';
import { DIFICULDADE_MAX, DIFICULDADE_MIN, testeAtributo } from '../../core/testes.ts';
import { adicionarHabilidade, recompensar, removerHabilidade } from '../../sheets/edicoes.ts';
import { limparTexto } from '../../sheets/repositorio.ts';
import {
  adiar,
  aguardar,
  exigirJogador,
  exigirMestre,
  filtrarNomes,
  papel,
  personagemAtivo,
  resolverPersonagem,
  responder,
  responderOpcoes,
  SEP,
  type Botao,
  type Comando,
  type Formulario,
  type Interacao,
  type Autocompletar,
} from '../comando.ts';
import { ErroUsuario, mensagemDeErro } from '../erros.ts';
import { mostrarNaMesa } from '../rolagemNaMesa.ts';
import type { Servicos } from '../servicos.ts';
import { COR, dadosD20, embed, linhaFaixa, seguro, sinal } from '../visual.ts';
import { MODOS } from './dados.ts';
import { sugerirPersonagens } from './ficha.ts';

function formularioTeste(atributo: Atributo, modo: Modo, jogadorId: string): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(['mestre', 'teste', atributo, modo, jogadorId].join(SEP))
    .setTitle(`Teste de ${NOME_ATRIBUTO[atributo]}`)
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Dificuldade (só você vê)')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('dificuldade')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(2)
            .setRequired(true),
        ),
      new LabelBuilder()
        .setLabel('O que está acontecendo')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('motivo')
            .setPlaceholder('Aparece para todos, como: atravessar a ponte quebrada')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(300)
            .setRequired(false),
        ),
    );
}

async function publicarTeste(i: Formulario, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const [, acao, atributo, modo, jogador] = i.customId.split(SEP);
  if (acao !== 'teste' || !ehAtributo(atributo ?? '')) return;
  const atr = atributo as Atributo;
  const texto = i.fields.getTextInputValue('dificuldade').trim();
  const dificuldade = Number(texto);
  if (!/^\d+$/.test(texto) || dificuldade < DIFICULDADE_MIN || dificuldade > DIFICULDADE_MAX) {
    throw new ErroUsuario(
      `A dificuldade precisa ser um número de ${DIFICULDADE_MIN} a ${DIFICULDADE_MAX}. Use \`/mestre teste\` de novo.`,
    );
  }
  const motivo = i.fields.getTextInputValue('motivo').trim();
  const alvoId = jogador ? jogador : null;
  const id = s.dados.testes.criar({
    guildId: i.guildId,
    atributo: atr,
    dificuldade,
    modo: modo as Modo,
    motivo: motivo || null,
    alvoId,
  });
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mestre.teste',
    detalhes: { atributo: atr, dificuldade },
  });
  const linhas = [
    ...(motivo ? [seguro(motivo), ''] : []),
    alvoId
      ? `<@${alvoId}>, é a sua vez de rolar.`
      : 'Cada jogador rola uma vez, com o seu personagem.',
    ...(modo === 'normal' ? [] : [`O teste é com **${modo ?? ''}**.`]),
  ];
  await i.reply({
    ...(alvoId ? { content: `<@${alvoId}>`, allowedMentions: { users: [alvoId] } } : {}),
    embeds: [
      embed(`🎲 Teste de ${NOME_ATRIBUTO[atr]}`)
        .setDescription(linhas.join('\n'))
        .setFooter({ text: 'A dificuldade fica com o mestre.' }),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(['mestre', 'rolar', id].join(SEP))
          .setLabel('Rolar')
          .setEmoji('🎲')
          .setStyle(ButtonStyle.Primary),
      ),
    ],
  });
}

async function rolarTeste(i: Botao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const id = Number(i.customId.split(SEP)[2]);
  const teste = s.dados.testes.obter(i.guildId, id);
  if (!teste) throw new ErroUsuario('Esse teste já expirou. Peça outro ao mestre.');
  if (teste.alvoId && teste.alvoId !== i.user.id) {
    throw new ErroUsuario('O mestre pediu esse teste para outra pessoa.');
  }
  const repetido = 'Você já rolou esse teste. Cada jogador rola uma vez.';
  if (s.dados.testes.jaRolou(id, i.user.id)) throw new ErroUsuario(repetido);
  const { aba } = personagemAtivo(i, s);
  const ficha = await aguardar(i, s.fichas(i.guildId).buscarFicha(aba));
  if (!s.dados.testes.marcarRolado(id, i.user.id)) throw new ErroUsuario(repetido);
  const bonus = ficha.atributos[teste.atributo].bonus;
  const r = testeAtributo({ bonus, dificuldade: teste.dificuldade, modo: teste.modo });
  const nome = ficha.apelido ?? ficha.nome ?? ficha.aba;
  const e = embed(
    `${r.sucesso ? '✅ Sucesso' : '❌ Falha'} em ${NOME_ATRIBUTO[teste.atributo]} · ${seguro(nome)}`,
    r.sucesso ? COR.sucesso : COR.falha,
  ).setDescription(
    `${dadosD20(r.rolagem)} ${sinal(bonus)} = **${r.total}**\n\n${linhaFaixa(r.faixa)}`,
  );
  await (i.deferred ? i.followUp({ embeds: [e] }) : i.reply({ embeds: [e] }));
  mostrarNaMesa(i, s, e);
}

async function habilidade(i: Interacao, s: Servicos): Promise<void> {
  await adiar(i, true);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem', true));
  const pedida = limparTexto(i.options.getString('habilidade', true));
  const remover = i.options.getBoolean('remover') ?? false;
  const legado = i.options.getBoolean('legado') ?? false;
  const nome = await s
    .fichas(i.guildId)
    .alterar(aba, (g) =>
      remover ? removerHabilidade(g, pedida) : adicionarHabilidade(g, pedida, legado),
    );
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mestre.habilidade',
    alvo: aba,
    detalhes: { habilidade: nome, remover },
  });
  await responder(i, {
    embeds: [
      embed(remover ? '✨ Habilidade retirada' : '✨ Habilidade nova', COR.sucesso).setDescription(
        remover
          ? `**${seguro(aba)}** não tem mais **${seguro(nome)}**.`
          : `**${seguro(aba)}** agora tem **${seguro(nome)}**.`,
      ),
    ],
  });
}

const MAX_RECOMPENSADOS = 10;

async function recompensa(i: Interacao, s: Servicos): Promise<void> {
  const xp = i.options.getInteger('xp') ?? 0;
  const dinheiro = i.options.getInteger('dinheiro') ?? 0;
  if (!xp && !dinheiro) throw new ErroUsuario('Preencha o XP, o dinheiro ou os dois.');
  const nomes = i.options
    .getString('personagens', true)
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  if (!nomes.length || nomes.length > MAX_RECOMPENSADOS) {
    throw new ErroUsuario(
      `Escreva de 1 a ${MAX_RECOMPENSADOS} personagens, separados por vírgula.`,
    );
  }
  await adiar(i, true);
  const abas = new Set<string>();
  for (const n of nomes) abas.add(await resolverPersonagem(i, s, n));
  const linhas: string[] = [];
  let falhas = 0;
  for (const aba of abas) {
    try {
      const r = await s.fichas(i.guildId).alterar(aba, (g) => recompensar(g, xp, dinheiro));
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'mestre.recompensa',
        alvo: aba,
        detalhes: { xp, dinheiro },
      });
      s.mesasVtt.avisar(i.guildId, { type: 'bot_recompensa', personagem: aba, xp, dinheiro });
      const agora = [
        ...(r.xp ? [`XP ${r.xp.atual}${r.xp.proximo === null ? '' : `/${r.xp.proximo}`}`] : []),
        ...(r.dinheiro === null ? [] : [`dinheiro ${r.dinheiro}`]),
      ];
      linhas.push(
        `✅ **${seguro(aba)}:** ${agora.join(' · ')}${r.podeSubir ? ' ⬆️ já pode subir de nível' : ''}`,
      );
    } catch (erro) {
      falhas++;
      const m = mensagemDeErro(erro);
      if (m.inesperado) s.log.error('falha ao lançar recompensa', { aba, erro });
      linhas.push(`❌ **${seguro(aba)}:** ${m.texto}`);
    }
  }
  const e = embed('🏆 Recompensa', falhas ? COR.aviso : COR.sucesso).setDescription(
    linhas.join('\n').slice(0, 4000),
  );
  if (falhas)
    e.setFooter({
      text: 'Antes de repetir, confira a ficha de quem falhou. Repita só para quem não recebeu.',
    });
  await responder(i, { embeds: [e] });
}

async function sugerir(i: Autocompletar, s: Servicos): Promise<void> {
  if (papel(i, s) !== 'mestre') return i.respond([]);
  const { name, value } = i.options.getFocused(true);
  if (name === 'habilidade') {
    if (i.options.getBoolean('remover')) {
      const aba = i.options.getString('personagem');
      if (!aba) return i.respond([]);
      const f = await s.fichas(i.guildId).buscarFicha(aba);
      return responderOpcoes(
        i,
        filtrarNomes([...(f.legado ? [f.legado] : []), ...f.habilidades], value),
      );
    }
    return responderOpcoes(
      i,
      s.catalogo.habilidades.sugerir(value).map((h) => h.nome),
    );
  }
  if (name !== 'personagens') return sugerirPersonagens(i, s);
  const corte = value.lastIndexOf(',') + 1;
  const antes = value.slice(0, corte).trim();
  const abas = await s.fichas(i.guildId).listarPersonagens();
  await responderOpcoes(
    i,
    filtrarNomes(abas, value.slice(corte))
      .map((a) => (antes ? `${antes} ${a}` : a))
      .filter((a) => a.length <= 100),
  );
}

export const mestreCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('mestre')
    .setDescription('Só o mestre: testes, recompensas, habilidades e jogar como um personagem')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('assumir')
        .setDescription('Testes, ficha e Oráculo passam a usar a ficha deste personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha a assumir')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('horas')
            .setDescription('Por quantas horas (se vazio, 2)')
            .setMinValue(1)
            .setMaxValue(12),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('soltar').setDescription('Para de jogar como o personagem e volta a ser o mestre'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('teste')
        .setDescription(
          'Pede um teste: os jogadores rolam num botão e a dificuldade fica escondida',
        )
        .addStringOption((o) =>
          o
            .setName('atributo')
            .setDescription('Atributo do teste')
            .setRequired(true)
            .addChoices(
              ...ATRIBUTOS.map((a) => ({ name: `${NOME_ATRIBUTO[a]} (${a})`, value: a })),
            ),
        )
        .addUserOption((o) =>
          o.setName('jogador').setDescription('Quem rola (se vazio, todos os jogadores)'),
        )
        .addStringOption((o) =>
          o
            .setName('modo')
            .setDescription('Rola com vantagem ou desvantagem')
            .addChoices(...MODOS),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('recompensa')
        .setDescription('Soma XP e dinheiro na ficha de um ou mais personagens')
        .addStringOption((o) =>
          o
            .setName('personagens')
            .setDescription('Quem recebe, com os nomes separados por vírgula')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('xp')
            .setDescription('XP para cada um (negativo tira)')
            .setMinValue(-10_000)
            .setMaxValue(10_000),
        )
        .addIntegerOption((o) =>
          o
            .setName('dinheiro')
            .setDescription('Ouris para cada um (negativo tira)')
            .setMinValue(-100_000_000)
            .setMaxValue(100_000_000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('habilidade')
        .setDescription('Dá ou tira uma habilidade de um personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha a mudar')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('habilidade')
            .setDescription('Nome da habilidade')
            .setRequired(true)
            .setMaxLength(100)
            .setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('remover').setDescription('Tira a habilidade em vez de dar'),
        )
        .addBooleanOption((o) =>
          o.setName('legado').setDescription('Põe no espaço da habilidade Legado'),
        ),
    )
    .toJSON(),

  formularios: { prefixo: 'mestre', executar: publicarTeste },
  botoes: { prefixo: 'mestre', executar: rolarTeste },

  async executar(i, s) {
    exigirMestre(i, s);
    if (i.options.getSubcommand() === 'teste') {
      await i.showModal(
        formularioTeste(
          i.options.getString('atributo', true) as Atributo,
          (i.options.getString('modo') ?? 'normal') as Modo,
          i.options.getUser('jogador')?.id ?? '',
        ),
      );
      return;
    }
    if (i.options.getSubcommand() === 'habilidade') return habilidade(i, s);
    if (i.options.getSubcommand() === 'recompensa') return recompensa(i, s);
    if (i.options.getSubcommand() === 'soltar') {
      const antes = s.dados.assumidos.soltar(i.guildId, i.user.id);
      if (antes) {
        s.dados.auditoria.registrar({
          guildId: i.guildId,
          usuarioId: i.user.id,
          acao: 'mestre.soltar',
          alvo: antes.aba,
        });
      }
      await responder(i, {
        privado: true,
        content: antes
          ? `Você soltou **${seguro(antes.aba)}** e voltou a agir como mestre.`
          : 'Você não estava jogando como nenhum personagem.',
      });
      return;
    }
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba)
      throw new ErroUsuario(
        'Não encontrei essa ficha na planilha. Confira o nome nas sugestões do campo.',
      );
    const horas = i.options.getInteger('horas') ?? 2;
    const r = s.dados.assumidos.assumir(i.guildId, i.user.id, aba, horas * 60 * 60_000);
    s.dados.auditoria.registrar({
      guildId: i.guildId,
      usuarioId: i.user.id,
      acao: 'mestre.assumir',
      alvo: aba,
      detalhes: { horas },
    });
    await responder(i, {
      embeds: [
        embed(`🎭 Jogando como ${seguro(aba)}`, COR.principal).setDescription(
          `Até <t:${Math.floor(r.ate / 1000)}:t>, \`/teste\`, \`/investigar\`, \`/furtividade\`, \`/atacar\`, \`/ficha ver\` e o Oráculo usam a ficha de **${seguro(aba)}**.\nO Oráculo responde como responderia ao jogador, sem o conteúdo secreto do mestre. Para voltar, use \`/mestre soltar\`.`,
        ),
      ],
    });
  },

  autocompletar: sugerir,
};
