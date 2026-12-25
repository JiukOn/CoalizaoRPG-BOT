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
import { chaveBusca } from '../../core/text.ts';
import { SENHA_MAX, SENHA_MIN } from '../../storage/acessos.ts';
import { ErroFichaCheia, MAX_CONTAS_POR_FICHA } from '../../storage/vinculos.ts';
import {
  adiar,
  EFEMERO,
  exigirJogador,
  exigirMestre,
  filtrarNomes,
  papel,
  responder,
  responderOpcoes,
  SEP,
  type Botao,
  type Comando,
  type Formulario,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { caberNaMensagem, COR, embed, paginarLinhas, seguro } from '../visual.ts';
import { sugerirPersonagens } from './ficha.ts';
import type { Servicos } from '../servicos.ts';

// ---------------------------------------------------------------------------
// Login por código
// ---------------------------------------------------------------------------

const PREFIXO = 'personagem';
const NAO_ACHEI = 'Não encontrei essa ficha na planilha. Confira o nome nas sugestões do campo.';
const CAMPO_PERSONAGEM = 'personagem';
const CAMPO_CODIGO = 'codigo';
const CAMPO_NOVA = 'nova';
const CAMPO_CONFIRMAR = 'confirmar';

/** Personagem cuja senha o jogador está trocando (o formulário não carrega a aba). */
const TROCANDO_SENHA = new Map<string, { aba: string; ate: number }>();
const TEMPO_FORMULARIO_MS = 15 * 60_000;

const REGRAS_SENHA = `De ${SENHA_MIN} a ${SENHA_MAX} caracteres, com letra, número e símbolo`;

function camposSenha(): LabelBuilder[] {
  const campo = (id: string, rotulo: string) =>
    new LabelBuilder()
      .setLabel(rotulo)
      .setTextInputComponent(
        new TextInputBuilder()
          .setCustomId(id)
          .setPlaceholder(REGRAS_SENHA.slice(0, 100))
          .setStyle(TextInputStyle.Short)
          .setMinLength(SENHA_MIN)
          .setMaxLength(SENHA_MAX)
          .setRequired(true),
      );
  return [campo(CAMPO_NOVA, 'Nova senha'), campo(CAMPO_CONFIRMAR, 'Repita a nova senha')];
}

function formularioSenhaJogador(aba: string): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(`${PREFIXO}${SEP}senha`)
    .setTitle(`Nova senha de ${aba}`.slice(0, 45))
    .addLabelComponents(...camposSenha());
}

function formularioSenhaMestre(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(`vinculo${SEP}senha`)
    .setTitle('Senha para um personagem')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Personagem (nome da ficha)')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId(CAMPO_PERSONAGEM)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(true),
        ),
      ...camposSenha(),
    );
}

/** Confere as duas senhas, grava e avisa as contas ligadas à ficha. */
async function gravarSenha(i: Formulario, s: Servicos, aba: string, por: 'jogador' | 'mestre') {
  const nova = i.fields.getTextInputValue(CAMPO_NOVA);
  if (nova !== i.fields.getTextInputValue(CAMPO_CONFIRMAR)) {
    throw new ErroUsuario(
      'As duas senhas digitadas são diferentes. Abra o formulário e tente de novo.',
    );
  }
  s.dados.acessos.definirSenha(i.guildId, aba, nova, i.user.id);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'vinculo.senha',
    alvo: aba,
    detalhes: { por },
  });
  const outros = s.dados.vinculos
    .donosDe(i.guildId, aba)
    .map((v) => v.usuarioId)
    .filter((u) => u !== i.user.id);
  for (const u of outros) {
    await i.client.users
      .send(
        u,
        `A senha de **${seguro(aba)}** no servidor **${seguro(i.guild.name)}** foi trocada por <@${i.user.id}>. Sua conta continua ligada ao personagem. Se você não combinou essa troca, avise o mestre.`,
      )
      .catch(() => undefined);
  }
  await responder(i, {
    embeds: [
      embed('🔑 Senha trocada', COR.sucesso).setDescription(
        `A partir de agora, **${seguro(aba)}** entra com a nova senha em \`/personagem entrar\`. O código ou a senha anterior não funciona mais, e quem já estava ligado à ficha continua ligado.${outros.length ? `\nAvisei ${outros.map((u) => `<@${u}>`).join(' e ')} por mensagem privada.` : ''}`,
      ),
    ],
  });
}

/** Login já conferido esperando o jogador escolher qual conta substituir (ficha cheia). */
const ESPERANDO_TROCA = new Map<string, { aba: string; ate: number }>();
const TEMPO_TROCA_MS = 5 * 60_000;

function formularioEntrar(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(`${PREFIXO}${SEP}entrar`)
    .setTitle('Entrar com um personagem')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Personagem (nome da ficha)')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId(CAMPO_PERSONAGEM)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(true),
        ),
      new LabelBuilder()
        .setLabel('Código de acesso ou senha')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId(CAMPO_CODIGO)
            .setPlaceholder('O código que o mestre passou ou a sua senha')
            .setStyle(TextInputStyle.Short)
            .setMinLength(SENHA_MIN)
            .setMaxLength(SENHA_MAX)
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
        .setLabel(`Tirar ${nome}`.slice(0, 80))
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
        embed('👥 Ficha cheia', COR.aviso).setDescription(
          `O código está certo, mas **${seguro(aba)}** já tem ${MAX_CONTAS_POR_FICHA} contas ligadas: ${erro.contas.map((c) => `<@${c}>`).join(' e ')}.\nEscolha qual delas sai para a sua entrar. A conta removida recebe um aviso. Você tem 5 minutos para decidir.`,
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
        `Sua conta foi desligada de **${seguro(aba)}** no servidor **${seguro(i.guild.name)}** porque outra conta entrou com o código da ficha. Se isso não foi combinado, avise o mestre.`,
      )
      .catch(() => undefined);
  }
  await responder(i, {
    embeds: [
      embed('🔓 Você entrou', COR.sucesso).setDescription(
        `Agora você joga com **${seguro(aba)}**. Os testes, \`/ficha ver\`, \`/iniciativa entrar\` e o Oráculo passam a usar esta ficha.${r.substituido ? `\n<@${r.substituido}> saiu da ficha.` : ''}\n\nQuer entrar com uma senha sua da próxima vez? Use \`/personagem senha\`.`,
      ),
    ],
    components: [],
  });
}

async function aoEnviarFormulario(i: Formulario, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  if (i.customId.split(SEP)[1] === 'senha') {
    const chave = `${i.guildId}|${i.user.id}`;
    const pedido = TROCANDO_SENHA.get(chave);
    TROCANDO_SENHA.delete(chave);
    if (!pedido || pedido.ate < Date.now()) {
      throw new ErroUsuario('Esse formulário expirou. Use `/personagem senha` de novo.');
    }
    if (!s.dados.vinculos.ehDono(i.guildId, i.user.id, pedido.aba)) {
      throw new ErroUsuario(`Sua conta não está mais ligada a "${pedido.aba}".`);
    }
    await i.deferReply(EFEMERO);
    await gravarSenha(i, s, pedido.aba, 'jogador');
    return;
  }
  await i.deferReply(EFEMERO);
  const acessos = s.dados.acessos;
  const espera = acessos.bloqueio(i.guildId, i.user.id);
  if (espera > 0) {
    throw new ErroUsuario(
      `Foram muitas tentativas erradas. Espere ${minutos(espera)} e tente de novo.`,
    );
  }
  const nome = i.fields.getTextInputValue(CAMPO_PERSONAGEM).trim();
  const codigo = i.fields.getTextInputValue(CAMPO_CODIGO);
  const aba = nome ? await s.fichas(i.guildId).encontrarAba(nome) : null;
  if (aba && acessos.bloqueioDaFicha(i.guildId, aba) > 0) {
    throw new ErroUsuario(
      `O acesso a **${seguro(aba)}** foi travado depois de muitas tentativas erradas. Tente mais tarde ou fale com o mestre.`,
    );
  }
  // Confere sempre (mesmo sem ficha) para a resposta não revelar quais fichas existem.
  const certo = acessos.conferir(i.guildId, aba ?? nome, codigo);
  if (!aba || !certo) {
    const restam = acessos.falhou(i.guildId, i.user.id, aba);
    if (aba && acessos.bloqueioDaFicha(i.guildId, aba) > 0) {
      s.dados.auditoria.registrar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        acao: 'vinculo.travado',
        alvo: aba,
      });
      s.log.warn('login de personagem travado por excesso de tentativas', {
        guild: i.guildId,
        aba,
      });
    }
    throw new ErroUsuario(
      restam > 0
        ? `Personagem ou código incorretos. Você ainda tem ${restam === 1 ? '1 tentativa' : `${restam} tentativas`} nos próximos 15 minutos.`
        : 'Personagem ou código incorretos. Suas tentativas acabaram; espere 15 minutos.',
    );
  }
  acessos.acertou(i.guildId, i.user.id);
  await concluirEntrada(i, s, aba);
}

async function aoClicar(i: Botao, s: Servicos): Promise<void> {
  const [, acao, alvo] = i.customId.split(SEP);
  const chave = `${i.guildId}|${i.user.id}`;
  const espera = ESPERANDO_TROCA.get(chave);
  exigirJogador(i, s);
  await i.deferUpdate();
  if (acao === 'cancelar') {
    ESPERANDO_TROCA.delete(chave);
    await responder(i, { content: 'Entrada cancelada. Nada mudou.', embeds: [], components: [] });
    return;
  }
  if (!espera || espera.ate < Date.now() || !alvo) {
    ESPERANDO_TROCA.delete(chave);
    throw new ErroUsuario('Esse pedido expirou. Use `/personagem entrar` de novo.');
  }
  await concluirEntrada(i, s, espera.aba, alvo);
}

/** "1 minuto", "5 minutos". */
function minutos(ms: number): string {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return n === 1 ? '1 minuto' : `${n} minutos`;
}

function limparEsperas(): void {
  const agora = Date.now();
  for (const [k, v] of ESPERANDO_TROCA) if (v.ate < agora) ESPERANDO_TROCA.delete(k);
  for (const [k, v] of TROCANDO_SENHA) if (v.ate < agora) TROCANDO_SENHA.delete(k);
}

export const personagemCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('personagem')
    .setDescription('Entra, troca e sai dos seus personagens neste servidor')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('pedir')
        .setDescription('Pede ao mestre para ligar uma ficha à sua conta')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha que você quer usar')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('trocar')
        .setDescription('Escolhe com qual dos seus personagens você joga agora')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem que passa a ser o ativo')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('meus').setDescription('Mostra os personagens ligados à sua conta'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('entrar')
        .setDescription('Entra com um personagem usando o código ou a senha da ficha'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('senha')
        .setDescription('Cria uma senha sua para entrar com um personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem (se vazio, o ativo)')
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('sair')
        .setDescription('Desliga sua conta de um personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Personagem (se vazio, o ativo)')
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

    if (sub === 'senha') {
      const informado = i.options.getString('personagem');
      const aba = informado
        ? v
            .personagens(i.guildId, i.user.id)
            .find((p) => chaveBusca(p.aba) === chaveBusca(informado))?.aba
        : v.ativo(i.guildId, i.user.id)?.aba;
      if (!aba) {
        throw new ErroUsuario(
          'Você só pode criar senha para um personagem com que já entrou. Veja os seus com `/personagem meus`.',
        );
      }
      TROCANDO_SENHA.set(`${i.guildId}|${i.user.id}`, {
        aba,
        ate: Date.now() + TEMPO_FORMULARIO_MS,
      });
      await i.showModal(formularioSenhaJogador(aba));
      return;
    }

    if (sub === 'sair') {
      const informado = i.options.getString('personagem');
      const meus = [
        ...v.personagens(i.guildId, i.user.id),
        ...v.pendentes(i.guildId).filter((p) => p.usuarioId === i.user.id),
      ];
      const aba = informado
        ? meus.find((p) => chaveBusca(p.aba) === chaveBusca(informado))?.aba
        : v.ativo(i.guildId, i.user.id)?.aba;
      if (!aba || !v.remover(i.guildId, i.user.id, aba)) {
        throw new ErroUsuario('Sua conta não está ligada a esse personagem.');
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
          embed('👋 Você saiu', COR.neutro).setDescription(
            `Sua conta não está mais ligada a **${seguro(aba)}**.${ativo ? ` Agora você joga com **${seguro(ativo.aba)}**.` : ' Para jogar de novo, use `/personagem entrar`.'}`,
          ),
        ],
      });
      return;
    }

    if (sub === 'meus') {
      const meus = v.personagens(i.guildId, i.user.id);
      const pendentes = v.pendentes(i.guildId).filter((p) => p.usuarioId === i.user.id);
      const linhas = [
        ...meus.map((p) => (p.ativo ? `⭐ **${seguro(p.aba)}** *(ativo)*` : `• ${seguro(p.aba)}`)),
        ...pendentes.map((p) => `⏳ ${seguro(p.aba)} *(esperando o mestre aprovar)*`),
      ];
      const e = embed('🎭 Seus personagens').setDescription(
        linhas.join('\n') ||
          'Você ainda não tem personagem neste servidor.\n\n• Recebeu um código do mestre? Use `/personagem entrar`.\n• Quer uma ficha que já existe? Use `/personagem pedir`.\n• Quer começar do zero? Use `/ficha criar`.',
      );
      if (meus.length > 1)
        e.setFooter({ text: 'Para trocar o personagem ativo, use /personagem trocar.' });
      await responder(i, { privado: true, embeds: [e] });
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
    if (!aba) throw new ErroUsuario(NAO_ACHEI);
    const r = v.solicitar(i.guildId, i.user.id, aba);
    const texto =
      r.status === 'aprovado'
        ? `**${seguro(aba)}** já está ligado à sua conta.`
        : `Pedido enviado para **${seguro(aba)}**. O mestre aprova com \`/vinculo aprovar\`, e até lá o pedido aparece em \`/personagem meus\`.`;
    await responder(i, {
      embeds: [embed('📨 Pedido de personagem', COR.principal).setDescription(texto)],
    });
  },

  async autocompletar(i, s) {
    if (['trocar', 'sair', 'senha'].includes(i.options.getSubcommand())) {
      const termo = i.options.getFocused();
      const v = s.dados.vinculos;
      const meus = v.personagens(i.guildId, i.user.id).map((p) => p.aba);
      if (i.options.getSubcommand() === 'sair') {
        const pedidos = v.pendentes(i.guildId).filter((p) => p.usuarioId === i.user.id);
        meus.push(...pedidos.map((p) => p.aba));
      }
      await responderOpcoes(i, filtrarNomes(meus, termo));
      return;
    }
    // Para pedir, sugere só abas com vaga.
    const termo = i.options.getFocused();
    const abas = await s.fichas(i.guildId).listarPersonagens();
    const livres = abas.filter((a) => s.dados.vinculos.temVaga(i.guildId, a));
    await responderOpcoes(i, filtrarNomes(livres, termo));
  },
};

export const vinculoCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('vinculo')
    .setDescription('Só o mestre: liga jogadores a fichas e cuida dos códigos de acesso')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('aprovar')
        .setDescription('Liga uma ficha a um jogador e aprova o pedido, se houver')
        .addUserOption((o) =>
          o.setName('jogador').setDescription('Quem vai jogar com a ficha').setRequired(true),
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha a ligar')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('remover')
        .setDescription('Desliga um jogador de uma ficha ou recusa um pedido')
        .addUserOption((o) =>
          o.setName('jogador').setDescription('Jogador a desligar').setRequired(true),
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha da qual ele sai')
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('codigo')
        .setDescription('Gera um código de acesso para uma ficha, ou apaga o atual')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha do código')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('revogar').setDescription('Apaga o código atual sem gerar outro'),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('senha').setDescription('Define uma senha para uma ficha, no lugar do código'),
    )
    .addSubcommand((sc) =>
      sc.setName('pendentes').setDescription('Mostra os pedidos de personagem esperando aprovação'),
    )
    .addSubcommand((sc) =>
      sc.setName('lista').setDescription('Mostra quem joga com cada personagem'),
    )
    .toJSON(),

  formularios: {
    prefixo: 'vinculo',
    async executar(i, s) {
      exigirMestre(i, s);
      await i.deferReply(EFEMERO);
      const nome = i.fields.getTextInputValue(CAMPO_PERSONAGEM).trim();
      const aba = await s.fichas(i.guildId).encontrarAba(nome);
      if (!aba)
        throw new ErroUsuario(
          `Não encontrei a ficha "${nome}". Confira como o nome aparece na planilha.`,
        );
      await gravarSenha(i, s, aba, 'mestre');
    },
  },

  async executar(i, s) {
    exigirMestre(i, s);
    const sub = i.options.getSubcommand();
    const v = s.dados.vinculos;

    if (sub === 'pendentes' || sub === 'lista') {
      const itens = sub === 'pendentes' ? v.pendentes(i.guildId) : v.todos(i.guildId);
      const pendentes = sub === 'pendentes';
      const linhas = itens.map(
        (x) => `<@${x.usuarioId}> → **${seguro(x.aba)}**${x.ativo && !pendentes ? ' ⭐' : ''}`,
      );
      const [primeiro, ...resto] = paginarLinhas(linhas, 2700);
      const capa = embed(
        pendentes ? '⏳ Pedidos esperando aprovação' : '🔗 Quem joga com quem',
      ).setDescription(
        primeiro ??
          (pendentes ? 'Nenhum pedido esperando.' : 'Nenhum jogador ligado a fichas ainda.'),
      );
      if (primeiro) {
        capa.setFooter({
          text: pendentes
            ? 'Para aprovar, use /vinculo aprovar. Para recusar, use /vinculo remover.'
            : 'A estrela marca o personagem ativo de cada jogador.',
        });
      }
      await responder(i, {
        privado: true,
        embeds: [
          capa,
          ...caberNaMensagem(resto, 5_500 - (primeiro?.length ?? 0)).map((b) =>
            embed('Continuação').setDescription(b),
          ),
        ],
      });
      return;
    }

    if (sub === 'senha') {
      await i.showModal(formularioSenhaMestre());
      return;
    }

    if (sub === 'codigo') {
      await adiar(i, true);
      const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
      if (!aba) throw new ErroUsuario(NAO_ACHEI);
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
            embed('🔒 Código apagado', COR.neutro).setDescription(
              havia
                ? `Ninguém mais entra em **${seguro(aba)}** com código até você gerar outro. Quem já entrou continua ligado; para desligar alguém, use \`/vinculo remover\`.`
                : `**${seguro(aba)}** não tinha código nem senha ativos.`,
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
              `Envie este código ao jogador **em particular**. Ele usa \`/personagem entrar\` e preenche o nome do personagem e o código.\n\n• Até ${MAX_CONTAS_POR_FICHA} contas podem usar a mesma ficha.\n• Depois de entrar, o jogador pode criar uma senha própria com \`/personagem senha\`.\n• Gerar outro código anula este e qualquer senha da ficha. Quem já entrou continua ligado.\n• Este código não será mostrado de novo.`,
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
    if (jogador.bot) throw new ErroUsuario('Bots não podem jogar com fichas.');
    await adiar(i, true);
    const informado = i.options.getString('personagem', true);
    const aba =
      (await s.fichas(i.guildId).encontrarAba(informado)) ??
      (sub === 'remover'
        ? [...v.todos(i.guildId), ...v.pendentes(i.guildId)].find(
            (x) => x.usuarioId === jogador.id && chaveBusca(x.aba) === chaveBusca(informado),
          )?.aba
        : undefined);
    if (!aba) throw new ErroUsuario(NAO_ACHEI);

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
          embed('🔗 Jogador ligado à ficha', COR.sucesso).setDescription(
            `<@${jogador.id}> agora joga com **${seguro(aba)}**.`,
          ),
        ],
      });
      return;
    }

    // remover
    const removido = v.remover(i.guildId, jogador.id, aba);
    if (!removido)
      throw new ErroUsuario('Esse jogador não está ligado a essa ficha nem tem pedido para ela.');
    s.dados.auditoria.registrar({
      guildId: i.guildId,
      usuarioId: i.user.id,
      acao: 'vinculo.remover',
      alvo: aba,
      detalhes: { jogador: jogador.id },
    });
    await responder(i, {
      embeds: [
        embed('✂️ Jogador desligado', COR.neutro).setDescription(
          `<@${jogador.id}> não está mais ligado a **${seguro(aba)}**.`,
        ),
      ],
    });
  },

  async autocompletar(i, s) {
    if (i.options.getSubcommand() === 'remover' && papel(i, s) === 'mestre') {
      const v = s.dados.vinculos;
      const ligadas = [...v.pendentes(i.guildId), ...v.todos(i.guildId)].map((x) => x.aba);
      await responderOpcoes(i, filtrarNomes(ligadas, i.options.getFocused()));
      return;
    }
    await sugerirPersonagens(i, s, false);
  },
};

export const mestreCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('mestre')
    .setDescription('Só o mestre: joga por um tempo como um dos personagens')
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
          : 'Você não estava jogando como nenhum personagem.',
      });
      return;
    }
    await adiar(i, true);
    const aba = await s.fichas(i.guildId).encontrarAba(i.options.getString('personagem', true));
    if (!aba) throw new ErroUsuario(NAO_ACHEI);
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

  async autocompletar(i, s) {
    await sugerirPersonagens(i, s, false);
  },
};

export const guildaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('guilda')
    .setDescription('Mostra os membros e o inventário de uma guilda')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('nome')
        .setDescription('Guilda a mostrar (se vazio, a primeira da planilha)')
        .setAutocomplete(true),
    )
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    await adiar(i);
    const g = await s.fichas(i.guildId).buscarGuilda(i.options.getString('nome') ?? undefined);
    const membros = g.membros.map(
      (m) => `• ${seguro(m.nome)}${m.cargo ? ` *(${seguro(m.cargo)})*` : ''}`,
    );
    const itens = g.inventario.map(
      (x) => `• ${seguro(x.nome)}${x.quantidade > 1 ? ` ×${x.quantidade}` : ''}`,
    );
    const e = embed(`🏰 Guilda ${seguro(g.nome)}`);
    const blocosMembros = caberNaMensagem(paginarLinhas(membros).slice(0, 3), 3_000);
    const blocosItens = caberNaMensagem(
      paginarLinhas(itens),
      5_500 - blocosMembros.join('').length,
    );
    for (const [n, b] of blocosMembros.entries()) {
      e.addFields({
        name: n === 0 ? `Membros (${g.membros.length})` : '​',
        value: b,
        inline: true,
      });
    }
    for (const [n, b] of blocosItens.entries()) {
      e.addFields({
        name: n === 0 ? `Inventário (${g.inventario.length})` : '​',
        value: b,
        inline: true,
      });
    }
    if (!membros.length && !itens.length)
      e.setDescription('Esta guilda ainda não tem membros nem itens na planilha.');
    await responder(i, { embeds: [e] });
  },

  async autocompletar(i, s) {
    const termo = i.options.getFocused();
    const guildas = await s.fichas(i.guildId).listarGuildas();
    await responderOpcoes(i, filtrarNomes(guildas, termo));
  },
};
