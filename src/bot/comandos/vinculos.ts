import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  InteractionContextType,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { ErroFichaCheia, MAX_CONTAS_POR_FICHA } from '../../storage/vinculos.ts';
import {
  adiar,
  EFEMERO,
  exigirJogador,
  exigirMestre,
  responder,
  responderOpcoes,
  SEP,
  type Botao,
  type Comando,
  type Formulario,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { COR, embed, paginarLinhas, seguro } from '../visual.ts';
import { sugerirPersonagens } from './ficha.ts';
import type { Servicos } from '../servicos.ts';

// ---------------------------------------------------------------------------
// Login por código
// ---------------------------------------------------------------------------

const PREFIXO = 'personagem';
const CAMPO_PERSONAGEM = 'personagem';
const CAMPO_CODIGO = 'codigo';

/** Login já conferido esperando o jogador escolher qual conta substituir (ficha cheia). */
const ESPERANDO_TROCA = new Map<string, { aba: string; ate: number }>();
const TEMPO_TROCA_MS = 5 * 60_000;

function formularioEntrar(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(`${PREFIXO}${SEP}entrar`)
    .setTitle('Entrar com um personagem')
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(CAMPO_PERSONAGEM)
          .setLabel('Personagem (nome da ficha)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(100)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(CAMPO_CODIGO)
          .setLabel('Código de acesso (o mestre te passa)')
          .setPlaceholder('XXXX-XXXX-XXXX')
          .setStyle(TextInputStyle.Short)
          .setMinLength(12)
          .setMaxLength(20)
          .setRequired(true),
      ),
    );
}

/** Liga a conta à ficha; se a ficha estiver cheia, pergunta qual conta substituir. */
async function concluirEntrada(
  i: Formulario | Botao,
  s: Servicos,
  aba: string,
  substituir?: string,
): Promise<void> {
  const chave = `${i.guildId}|${i.user.id}`;
  let r;
  try {
    r = s.dados.vinculos.entrar(i.guildId, i.user.id, aba, substituir);
  } catch (erro) {
    if (!(erro instanceof ErroFichaCheia)) throw erro;
    ESPERANDO_TROCA.set(chave, { aba, ate: Date.now() + TEMPO_TROCA_MS });
    const botoes = erro.contas.map((id, n) => {
      const nome = i.guild.members.cache.get(id)?.displayName ?? `conta ${n + 1}`;
      return new ButtonBuilder()
        .setCustomId(`${PREFIXO}${SEP}substituir${SEP}${id}`)
        .setLabel(`Substituir ${nome}`.slice(0, 80))
        .setStyle(ButtonStyle.Danger);
    });
    botoes.push(
      new ButtonBuilder()
        .setCustomId(`${PREFIXO}${SEP}cancelar`)
        .setLabel('Cancelar')
        .setStyle(ButtonStyle.Secondary),
    );
    await responder(i, {
      embeds: [
        embed('Ficha cheia', COR.aviso).setDescription(
          `O código está certo, mas **${seguro(aba)}** já está ligado a ${MAX_CONTAS_POR_FICHA} contas: ${erro.contas.map((c) => `<@${c}>`).join(' e ')}.\nEscolha qual conta sai para a sua entrar (ela será avisada). Isto vale por 5 minutos.`,
        ),
      ],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(botoes)],
    });
    return;
  }
  ESPERANDO_TROCA.delete(chave);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'vinculo.entrar',
    alvo: aba,
    ...(r.substituido ? { detalhes: { substituido: r.substituido } } : {}),
  });
  if (r.substituido) {
    await i.client.users
      .send(
        r.substituido,
        `Sua conta foi desligada do personagem **${seguro(aba)}** no servidor **${seguro(i.guild.name)}**, porque outra conta entrou com o código da ficha. Se não foi você, avise o mestre.`,
      )
      .catch(() => undefined);
  }
  await responder(i, {
    embeds: [
      embed('🔓 Você entrou', COR.sucesso).setDescription(
        `Agora você joga com **${seguro(aba)}**. Seus testes, \`/ficha ver\` e o Oráculo usam esta ficha.${r.substituido ? `\n<@${r.substituido}> foi desligado(a) da ficha.` : ''}`,
      ),
    ],
    components: [],
  });
}

async function aoEnviarFormulario(i: Formulario, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  await i.deferReply(EFEMERO);
  const acessos = s.dados.acessos;
  const espera = acessos.bloqueio(i.guildId, i.user.id);
  if (espera > 0) {
    throw new ErroUsuario(
      `Muitas tentativas erradas. Tente de novo em ${Math.ceil(espera / 60_000)} min.`,
    );
  }
  const nome = i.fields.getTextInputValue(CAMPO_PERSONAGEM).trim();
  const codigo = i.fields.getTextInputValue(CAMPO_CODIGO);
  const aba = nome ? await s.fichas(i.guildId).encontrarAba(nome) : null;
  // Confere sempre (mesmo sem ficha) para a resposta não revelar quais fichas existem.
  const certo = acessos.conferir(i.guildId, aba ?? nome, codigo);
  if (!aba || !certo) {
    const restam = acessos.falhou(i.guildId, i.user.id);
    throw new ErroUsuario(
      restam > 0
        ? `Personagem ou código incorretos. Restam ${restam} tentativa(s) nos próximos 15 minutos.`
        : 'Personagem ou código incorretos. Tentativas esgotadas: espere 15 minutos.',
    );
  }
  acessos.acertou(i.guildId, i.user.id);
  await concluirEntrada(i, s, aba);
}

async function aoClicar(i: Botao, s: Servicos): Promise<void> {
  const [, acao, alvo] = i.customId.split(SEP);
  const chave = `${i.guildId}|${i.user.id}`;
  const espera = ESPERANDO_TROCA.get(chave);
  await i.deferUpdate();
  if (acao === 'cancelar') {
    ESPERANDO_TROCA.delete(chave);
    await responder(i, { content: 'Entrada cancelada.', embeds: [], components: [] });
    return;
  }
  if (!espera || espera.ate < Date.now() || !alvo) {
    ESPERANDO_TROCA.delete(chave);
    throw new ErroUsuario('Este pedido expirou. Use `/personagem entrar` de novo.');
  }
  await concluirEntrada(i, s, espera.aba, alvo);
}

function limparEsperas(): void {
  const agora = Date.now();
  for (const [k, v] of ESPERANDO_TROCA) if (v.ate < agora) ESPERANDO_TROCA.delete(k);
}

export const personagemCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('personagem')
    .setDescription('Seus personagens neste servidor')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('pedir')
        .setDescription('Pede ao mestre para vincular uma ficha a você')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('trocar')
        .setDescription('Escolhe qual dos seus personagens está ativo')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) => sc.setName('meus').setDescription('Lista seus personagens'))
    .addSubcommand((sc) =>
      sc.setName('entrar').setDescription('Entra com um personagem usando o código da ficha'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('sair')
        .setDescription('Desliga sua conta de um personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem (padrão: o ativo)')
            .setAutocomplete(true),
        ),
    )
    .toJSON(),

  formularios: { prefixo: PREFIXO, executar: aoEnviarFormulario },
  botoes: { prefixo: PREFIXO, executar: aoClicar },

  async executar(i, s) {
    exigirJogador(i, s);
    const sub = i.options.getSubcommand();
    const v = s.dados.vinculos;
    limparEsperas();

    if (sub === 'entrar') {
      // O formulário precisa ser a primeira resposta: nada de adiar antes.
      await i.showModal(formularioEntrar());
      return;
    }

    if (sub === 'sair') {
      const informado = i.options.getString('personagem');
      const aba = informado ?? v.ativo(i.guildId, i.user.id)?.aba;
      if (!aba || !v.remover(i.guildId, i.user.id, aba)) {
        throw new ErroUsuario('Você não está ligado a esse personagem.');
      }
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'vinculo.sair',
        alvo: aba,
      });
      const ativo = v.ativo(i.guildId, i.user.id);
      await responder(i, {
        privado: true,
        embeds: [
          embed('Você saiu', COR.neutro).setDescription(
            `Sua conta não está mais ligada a **${seguro(aba)}**.${ativo ? ` Personagem ativo agora: **${seguro(ativo.aba)}**.` : ''}`,
          ),
        ],
      });
      return;
    }

    if (sub === 'meus') {
      const meus = v.personagens(i.guildId, i.user.id);
      const pendentes = v.pendentes(i.guildId).filter((p) => p.usuarioId === i.user.id);
      const linhas = [
        ...meus.map((p) => `${p.ativo ? '⭐' : '•'} ${seguro(p.aba)}`),
        ...pendentes.map((p) => `⏳ ${seguro(p.aba)} _(aguardando o mestre)_`),
      ];
      await responder(i, {
        privado: true,
        embeds: [
          embed('Seus personagens').setDescription(
            linhas.join('\n') ||
              'Nenhum ainda. Use `/personagem entrar` com o código do mestre, `/personagem pedir` ou `/ficha criar`.',
          ),
        ],
      });
      return;
    }

    if (sub === 'trocar') {
      const r = v.definirAtivo(i.guildId, i.user.id, i.options.getString('personagem', true));
      await responder(i, {
        privado: true,
        embeds: [
          embed('⭐ Personagem ativo', COR.sucesso).setDescription(
            `Agora você joga com **${seguro(r.aba)}**.`,
          ),
        ],
      });
      return;
    }

    // pedir
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');
    const r = v.solicitar(i.guildId, i.user.id, aba);
    const texto =
      r.status === 'aprovado'
        ? `**${seguro(aba)}** já é seu.`
        : `Pedido enviado. Um mestre precisa aprovar com \`/vinculo aprovar\`.`;
    await responder(i, { embeds: [embed('Vínculo', COR.principal).setDescription(texto)] });
  },

  async autocompletar(i, s) {
    if (['trocar', 'sair'].includes(i.options.getSubcommand())) {
      const termo = i.options.getFocused().toLowerCase();
      const meus = s.dados.vinculos.personagens(i.guildId, i.user.id).map((p) => p.aba);
      await responderOpcoes(
        i,
        meus.filter((a) => a.toLowerCase().includes(termo)),
      );
      return;
    }
    // Para pedir, sugere só abas com vaga.
    const termo = i.options.getFocused().toLowerCase();
    const abas = await s.fichas(i.guildId).listarPersonagens();
    const livres = abas.filter((a) => s.dados.vinculos.temVaga(i.guildId, a));
    await responderOpcoes(
      i,
      livres.filter((a) => a.toLowerCase().includes(termo)),
    );
  },
};

export const vinculoCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('vinculo')
    .setDescription('(Mestre) Liga jogadores a fichas')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('aprovar')
        .setDescription('Vincula uma ficha a um jogador (aprova o pedido, se houver)')
        .addUserOption((o) => o.setName('jogador').setDescription('Jogador').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('remover')
        .setDescription('Desfaz um vínculo ou recusa um pedido')
        .addUserOption((o) => o.setName('jogador').setDescription('Jogador').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('codigo')
        .setDescription('Gera (ou revoga) o código de acesso de uma ficha')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('revogar').setDescription('Apaga o código em vez de gerar um novo'),
        ),
    )
    .addSubcommand((sc) => sc.setName('pendentes').setDescription('Pedidos aguardando aprovação'))
    .addSubcommand((sc) => sc.setName('lista').setDescription('Quem joga com qual personagem'))
    .toJSON(),

  async executar(i, s) {
    exigirMestre(i, s);
    const sub = i.options.getSubcommand();
    const v = s.dados.vinculos;

    if (sub === 'pendentes' || sub === 'lista') {
      const itens = sub === 'pendentes' ? v.pendentes(i.guildId) : v.todos(i.guildId);
      const linhas = itens.map(
        (x) => `<@${x.usuarioId}> → **${seguro(x.aba)}**${x.ativo ? ' ⭐' : ''}`,
      );
      const [primeiro, ...resto] = paginarLinhas(linhas, 4000);
      await responder(i, {
        privado: true,
        embeds: [
          embed(sub === 'pendentes' ? '⏳ Pedidos pendentes' : '🔗 Vínculos').setDescription(
            primeiro ?? 'Nada por aqui.',
          ),
          ...resto.slice(0, 4).map((b) => embed('…').setDescription(b)),
        ],
      });
      return;
    }

    if (sub === 'codigo') {
      await adiar(i, true);
      const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
      if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');
      if (i.options.getBoolean('revogar')) {
        const havia = s.dados.acessos.revogar(i.guildId, aba);
        s.dados.auditoria.registrar({
          guildId: i.guildId,
          usuarioId: i.user.id,
          acao: 'vinculo.codigo.revogar',
          alvo: aba,
        });
        await responder(i, {
          embeds: [
            embed('🔒 Código revogado', COR.neutro).setDescription(
              havia
                ? `Ninguém mais entra em **${seguro(aba)}** com código até você gerar outro. Quem já entrou continua ligado (use \`/vinculo remover\` para desligar).`
                : `**${seguro(aba)}** não tinha código.`,
            ),
          ],
        });
        return;
      }
      const codigo = s.dados.acessos.gerar(i.guildId, aba, i.user.id);
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'vinculo.codigo',
        alvo: aba,
      });
      await responder(i, {
        embeds: [
          embed('🔑 Código de acesso', COR.principal)
            .setDescription(
              `Passe para o jogador **em particular**. Ele usa \`/personagem entrar\` e preenche o nome do personagem e o código.\n\n• Até ${MAX_CONTAS_POR_FICHA} contas podem usar a mesma ficha.\n• Gerar outro código invalida este; quem já entrou continua ligado.\n• O código não será mostrado de novo.`,
            )
            .addFields(
              { name: 'Personagem', value: seguro(aba), inline: true },
              { name: 'Código', value: `\`${codigo}\``, inline: true },
            ),
        ],
      });
      return;
    }

    const jogador = i.options.getUser('jogador', true);
    if (jogador.bot) throw new ErroUsuario('Bots não jogam (ainda).');
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');

    if (sub === 'aprovar') {
      v.aprovar(i.guildId, jogador.id, aba, i.user.id);
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'vinculo.aprovar',
        alvo: aba,
        detalhes: { jogador: jogador.id },
      });
      await responder(i, {
        embeds: [
          embed('🔗 Vínculo aprovado', COR.sucesso).setDescription(
            `<@${jogador.id}> agora joga com **${seguro(aba)}**.`,
          ),
        ],
      });
      return;
    }

    // remover
    const removido = v.remover(i.guildId, jogador.id, aba);
    if (!removido) throw new ErroUsuario('Esse jogador não tem vínculo nem pedido com essa ficha.');
    s.dados.auditoria.registrar({
      guildId: i.guildId,
      usuarioId: i.user.id,
      acao: 'vinculo.remover',
      alvo: aba,
      detalhes: { jogador: jogador.id },
    });
    await responder(i, {
      embeds: [
        embed('Vínculo removido', COR.neutro).setDescription(
          `<@${jogador.id}> não está mais ligado a **${seguro(aba)}**.`,
        ),
      ],
    });
  },

  async autocompletar(i, s) {
    await sugerirPersonagens(i, s, false);
  },
};

export const mestreCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('mestre')
    .setDescription('(Mestre) Age temporariamente como um personagem')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('assumir')
        .setDescription('Testes, ficha e Oráculo passam a usar este personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba da ficha')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('horas')
            .setDescription('Por quanto tempo (padrão: 2 h)')
            .setMinValue(1)
            .setMaxValue(12),
        ),
    )
    .addSubcommand((sc) => sc.setName('soltar').setDescription('Volta a agir como você mesmo'))
    .toJSON(),

  async executar(i, s) {
    exigirMestre(i, s);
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
          : 'Você não estava com nenhum personagem assumido.',
      });
      return;
    }
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario('Essa ficha não existe na planilha.');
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
        embed('🎭 Personagem assumido', COR.principal).setDescription(
          `Você está agindo como **${seguro(aba)}** até <t:${Math.floor(r.ate / 1000)}:t>.\n\`/teste\`, \`/investigar\`, \`/furtividade\`, \`/ficha ver\` e o Oráculo usam esta ficha, e o Oráculo responde como responderia ao jogador. Use \`/mestre soltar\` para voltar.`,
        ),
      ],
    });
  },

  async autocompletar(i, s) {
    await sugerirPersonagens(i, s, false);
  },
};

export const guildaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('guilda')
    .setDescription('Mostra a guilda: membros e inventário')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('nome').setDescription('Aba da guilda').setAutocomplete(true))
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    await adiar(i);
    const g = await s.fichas(i.guildId).buscarGuilda(i.options.getString('nome') ?? undefined);
    const membros = g.membros.map(
      (m) => `• ${seguro(m.nome)}${m.cargo ? ` — _${seguro(m.cargo)}_` : ''}`,
    );
    const itens = g.inventario.map(
      (x) => `• ${seguro(x.nome)}${x.quantidade > 1 ? ` ×${x.quantidade}` : ''}`,
    );
    const e = embed(`🏰 Guilda ${seguro(g.nome)}`);
    for (const [n, b] of paginarLinhas(membros).slice(0, 3).entries()) {
      e.addFields({
        name: n === 0 ? `Membros (${g.membros.length})` : '​',
        value: b,
        inline: true,
      });
    }
    for (const [n, b] of paginarLinhas(itens).slice(0, 5).entries()) {
      e.addFields({
        name: n === 0 ? `Inventário (${g.inventario.length})` : '​',
        value: b,
        inline: true,
      });
    }
    if (!membros.length && !itens.length) e.setDescription('Nada encontrado nesta aba.');
    await responder(i, { embeds: [e] });
  },

  async autocompletar(i, s) {
    const termo = i.options.getFocused().toLowerCase();
    const guildas = await s.fichas(i.guildId).listarGuildas();
    await responderOpcoes(
      i,
      guildas.filter((g) => g.toLowerCase().includes(termo)),
    );
  },
};
