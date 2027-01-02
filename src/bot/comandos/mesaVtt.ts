import { randomBytes, randomUUID } from 'node:crypto';
import {
  cifrarAviso,
  escreverCodigo,
  novaChave,
  textoDoAviso,
  type Pareamento,
} from '@coalizao/compartilhado/ligacao.ts';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type TextChannel,
} from 'discord.js';
import type { MesaVtt } from '../../storage/mesasVtt.ts';
import type { SessaoVtt } from '../../storage/sessoesVtt.ts';
import { apelidoDaMesa } from '../../vtt/copias.ts';
import type { MesaAberta } from '../../vtt/ligacao.ts';
import {
  adiar,
  EFEMERO,
  exigirJogador,
  exigirMestre,
  filtrarNomes,
  personagemEmUso,
  responder,
  responderOpcoes,
  SEP,
  type Botao,
  type Comando,
  type Formulario,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import type { Servicos } from '../servicos.ts';
import {
  CAMPO_DA_HISTORIA,
  formularioDaSessao,
  PREFIXO_DA_MESA as PREFIXO,
} from '../sessaoDaMesa.ts';
import { caberNaMensagem, COR, cortar, embed, LIMITE, seguro } from '../visual.ts';

const MAX_MESAS = 10;
const MAX_NOME = 40;
const MAX_BOTOES = 5;
const ROLAGENS_NO_HISTORICO = 15;
const NOME_DO_WEBHOOK = 'Mesa Coalizão';
const DATA_DA_COPIA = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const PERMISSOES = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ManageWebhooks,
] as const;

interface Aberta {
  mesa: MesaVtt;
  estado: MesaAberta;
}

function mesasAbertas(guildId: string, s: Servicos): Aberta[] {
  return s.dados.mesas.doServidor(guildId).flatMap((mesa) => {
    const estado = s.mesasVtt.de(mesa.mesa)?.estado;
    return estado ? [{ mesa, estado }] : [];
  });
}

function mesaPeloNome(guildId: string, s: Servicos, nome: string): MesaVtt {
  const mesa = s.dados.mesas.buscar(guildId, nome);
  if (!mesa) {
    throw new ErroUsuario(
      `Não encontrei a mesa "${cortar(nome, MAX_NOME)}". Veja as mesas do servidor com \`/mesa ver\`.`,
    );
  }
  return mesa;
}

function botoesDeEntrada(abertas: readonly Aberta[]): ActionRowBuilder<ButtonBuilder>[] {
  if (!abertas.length) return [];
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      abertas.slice(0, MAX_BOTOES).map(({ mesa }) =>
        new ButtonBuilder()
          .setCustomId(`${PREFIXO}${SEP}entrar${SEP}${mesa.mesa}`)
          .setLabel(cortar(`Entrar em ${mesa.nome}`, 80))
          .setStyle(ButtonStyle.Primary),
      ),
    ),
  ];
}

async function apagarWebhook(i: Interacao, s: Servicos, mesa: MesaVtt): Promise<void> {
  try {
    await i.client.deleteWebhook(mesa.webhookId, { token: mesa.webhookToken });
  } catch (erro) {
    s.log.debug('não consegui apagar o webhook da mesa', { mesa: mesa.mesa, erro });
  }
}

async function conectar(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const nome = i.options.getString('nome', true).replace(/\s+/g, ' ').trim();
  if (!nome) throw new ErroUsuario('Escreva um nome para a mesa, como Quinta.');
  const canal = i.options.getChannel('canal', false, [ChannelType.GuildText]) ?? i.channel;
  if (canal?.type !== ChannelType.GuildText) {
    throw new ErroUsuario('Escolha no campo `canal` um canal de texto para as rolagens.');
  }
  const eu = i.guild.members.me;
  if (!eu || !canal.permissionsFor(eu).has(PERMISSOES)) {
    throw new ErroUsuario(
      `Falta permissão em <#${canal.id}>. Libere para o bot: ver canal, enviar mensagens e gerenciar webhooks.`,
    );
  }
  const existente = s.dados.mesas.buscar(i.guildId, nome);
  if (!existente && s.dados.mesas.doServidor(i.guildId).length >= MAX_MESAS) {
    throw new ErroUsuario(
      `Este servidor já tem ${MAX_MESAS} mesas. Tire uma com \`/mesa desconectar\` antes de criar outra.`,
    );
  }
  await adiar(i, true);
  const mesa = await criarLigacao(i, canal, nome, existente?.mesa ?? randomUUID());
  s.dados.mesas.guardar(mesa);
  s.mesasVtt.ligar(mesa);
  if (existente) await apagarWebhook(i, s, existente);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mesa.conectar',
    alvo: nome,
    detalhes: { canal: canal.id },
  });
  await responder(i, {
    embeds: [
      embed(`🔗 Falta um passo para ligar ${nome}`, COR.sucesso).setDescription(
        [
          'No VTT, abra a mesa, vá em **Servidor** e cole este código em **Discord**:',
          `\`\`\`\n${escreverCodigo(pareamentoDe(mesa))}\n\`\`\``,
          'Não mostre o código a ninguém: quem tem ele pode se passar pela sua mesa. Se vazar, use `/mesa conectar` de novo com o mesmo nome, e o código antigo deixa de valer.',
          '',
          `É uma vez só. Depois, sempre que a mesa abrir, o bot a encontra sozinho e mostra as rolagens públicas em <#${canal.id}>.`,
        ].join('\n'),
      ),
    ],
  });
}

async function criarLigacao(
  i: Interacao,
  canal: TextChannel,
  nome: string,
  id: string,
): Promise<MesaVtt> {
  const chave = novaChave();
  const webhook = await canal.createWebhook({
    name: NOME_DO_WEBHOOK,
    reason: `Ligação da mesa ${nome} com o VTT`,
  });
  try {
    const mensagem = await webhook.send({
      content: textoDoAviso(nome, cifrarAviso({ chave, mesa: id }, null)),
      allowedMentions: { parse: [] },
    });
    return {
      mesa: id,
      nome,
      chave,
      guildId: i.guildId,
      canalId: canal.id,
      webhookId: webhook.id,
      webhookToken: webhook.token,
      mensagemId: mensagem.id,
      criadoPor: i.user.id,
    };
  } catch (erro) {
    await webhook.delete().catch(() => undefined);
    throw erro;
  }
}

function pareamentoDe({
  mesa,
  nome,
  webhookId,
  webhookToken,
  mensagemId,
  chave,
}: MesaVtt): Pareamento {
  return { mesa, nome, webhookId, webhookToken, mensagemId, chave };
}

function descreverMesa(mesa: MesaVtt, s: Servicos): string {
  const ligacao = s.mesasVtt.de(mesa.mesa);
  const nome = `**${seguro(mesa.nome)}**`;
  if (ligacao?.avisoPerdido) {
    return `⚠️ ${nome}: o aviso dela foi apagado do canal. O mestre precisa usar \`/mesa conectar\` de novo.`;
  }
  const estado = ligacao?.estado;
  if (!estado) return `⚫ ${nome}: fechada`;
  const quem = estado.jogadores.length
    ? `na mesa: ${estado.jogadores.map(seguro).join(', ')}`
    : 'ninguém entrou ainda';
  return `🟢 ${nome}: aberta, ${quem}${estado.mestre ? '' : ' (o mestre ainda não chegou)'}`;
}

async function ver(i: Interacao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const mesas = s.dados.mesas.doServidor(i.guildId);
  if (!mesas.length) {
    throw new ErroUsuario(
      'Nenhuma mesa do VTT está ligada a este servidor. O mestre pode ligar uma com `/mesa conectar`.',
    );
  }
  await responder(i, {
    privado: true,
    embeds: [
      embed('🗺️ Mesas do VTT').setDescription(
        caberNaMensagem(
          mesas.map((m) => `${descreverMesa(m, s)}\n`),
          LIMITE.descricao,
        ).join(''),
      ),
    ],
    components: botoesDeEntrada(mesasAbertas(i.guildId, s)),
  });
}

async function entrar(i: Interacao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const nome = i.options.getString('mesa');
  if (nome) {
    await entregarLink(i, s, mesaPeloNome(i.guildId, s, nome));
    return;
  }
  const abertas = mesasAbertas(i.guildId, s);
  const [unica] = abertas;
  if (!unica) {
    throw new ErroUsuario(
      'Nenhuma mesa está aberta agora. Quando o mestre abrir a mesa para a internet, ela aparece em `/mesa ver`.',
    );
  }
  if (abertas.length === 1) {
    await entregarLink(i, s, unica.mesa);
    return;
  }
  await responder(i, {
    privado: true,
    embeds: [
      embed('🚪 Em qual mesa você quer entrar?').setDescription(
        abertas.length > MAX_BOTOES
          ? 'Escolha abaixo, ou informe o nome no campo `mesa` se ela não aparecer.'
          : 'Escolha abaixo. O link que vou mandar é só seu.',
      ),
    ],
    components: botoesDeEntrada(abertas),
  });
}

async function entregarLink(i: Interacao | Botao, s: Servicos, mesa: MesaVtt): Promise<void> {
  const ligacao = s.mesasVtt.de(mesa.mesa);
  const estado = ligacao?.estado;
  if (!estado) {
    throw new ErroUsuario(
      `A mesa **${seguro(mesa.nome)}** está fechada agora. Tente de novo quando o mestre abrir.`,
    );
  }
  if (!i.deferred) await i.deferReply(EFEMERO);
  const comum = `${estado.endereco}/player.html?code=${estado.codigo}`;
  const personagem = personagemEmUso(i, s)?.aba;
  const conta = randomBytes(24).toString('base64url');
  const bilhete = personagem ? await ligacao.pedirBilhete(personagem, conta) : null;

  if (personagem && bilhete?.situacao === 'pronto' && bilhete.bilhete) {
    s.dados.mesas.registrarEntrada(mesa.mesa, i.user.id, personagem, conta);
    await responder(i, {
      embeds: [
        embed(`🚪 Sua entrada em ${mesa.nome}`, COR.sucesso).setDescription(
          `Você entra direto como **${seguro(bilhete.heroi ?? personagem)}**, sem senha. O link é só seu, vale por 10 minutos e serve para um aparelho.`,
        ),
      ],
      components: [
        botaoDeLink('Entrar na mesa', `${comum}#entrada=${encodeURIComponent(bilhete.bilhete)}`),
      ],
    });
    return;
  }
  await responder(i, {
    embeds: [
      embed(`🚪 Entrada em ${mesa.nome}`, COR.aviso).setDescription(
        motivoSemBilhete(personagem, bilhete?.situacao),
      ),
    ],
    components: [botaoDeLink('Abrir a mesa', comum)],
  });
}

function motivoSemBilhete(personagem: string | undefined, situacao: string | undefined): string {
  if (!personagem) {
    return 'Você ainda não joga com nenhum personagem aqui no Discord. Use `/personagem entrar` para a mesa abrir direto nele. Este link leva à tela de usuário e senha: são o nome da ficha e o código que o mestre passou.';
  }
  if (situacao === 'sem_heroi') {
    return `Não achei um herói chamado **${seguro(personagem)}** no VTT. Peça ao mestre para deixar o nome igual ao da ficha ou ligar os dois em Servidor, no VTT. Depois entre por este link, com o nome da ficha e a sua senha.`;
  }
  if (situacao === 'sem_mestre') {
    return 'A mesa está aberta, mas o mestre ainda não chegou. Tente de novo em alguns minutos.';
  }
  return 'A mesa demorou para responder. Tente de novo, ou use este link e entre com o nome da ficha e a sua senha.';
}

function botaoDeLink(rotulo: string, url: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(rotulo).setURL(url),
  );
}

async function historico(i: Interacao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const mesa = mesaPeloNome(i.guildId, s, i.options.getString('mesa', true));
  const rolagens = s.dados.mesas.ultimasRolagens(mesa.mesa, ROLAGENS_NO_HISTORICO);
  const linhas = rolagens.map(
    (r) =>
      `<t:${Math.floor(r.criadoEm / 1000)}:R> **${seguro(r.quem)}**\n${cortar(r.texto, 400)}\n`,
  );
  await responder(i, {
    privado: true,
    embeds: [
      embed(`🎲 Últimas rolagens em ${mesa.nome}`).setDescription(
        linhas.length
          ? caberNaMensagem(linhas, LIMITE.descricao).join('')
          : 'Nenhuma rolagem do VTT chegou ainda.',
      ),
    ],
  });
}

async function desconectar(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const mesa = mesaPeloNome(i.guildId, s, i.options.getString('mesa', true));
  await adiar(i, true);
  s.mesasVtt.desligar(mesa.mesa);
  s.dados.mesas.remover(mesa.mesa);
  await apagarWebhook(i, s, mesa);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mesa.desconectar',
    alvo: mesa.nome,
  });
  await responder(i, {
    embeds: [
      embed('🔌 Mesa desligada', COR.sucesso).setDescription(
        `**${seguro(mesa.nome)}** não está mais ligada ao Discord, e o bot apagou o histórico de rolagens e os resumos de sessão dela, que o Oráculo também esqueceu. No VTT nada mudou.`,
      ),
    ],
  });
}

async function resumo(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const nome = i.options.getString('mesa');
  const mesas = nome ? [mesaPeloNome(i.guildId, s, nome)] : s.dados.mesas.doServidor(i.guildId);
  const [sessao] = mesas
    .flatMap((m) => s.dados.sessoes.ultima(m.mesa) ?? [])
    .sort((a, b) => b.abertaEm - a.abertaEm);
  if (!sessao) {
    throw new ErroUsuario(
      'Ainda não vi nenhuma sessão. Quando a mesa do VTT abrir ligada ao Discord, dá para contar aqui o que aconteceu.',
    );
  }
  await i.showModal(formularioDaSessao(sessao));
}

async function copias(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const lista = s.copias.listar(i.guildId);
  if (!lista.length) {
    throw new ErroUsuario(
      'Ainda não há cópia de nenhuma campanha. O bot faz a primeira cerca de um minuto depois que a mesa abre ligada ao Discord.',
    );
  }
  const linhas = lista.map(
    (c) =>
      `💾 <t:${Math.floor(c.em / 1000)}:f> · **${seguro(c.mesa)}** · ${(c.tamanho / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB\n`,
  );
  await responder(i, {
    privado: true,
    embeds: [
      embed('💾 Cópias da campanha').setDescription(
        `${linhas.join('')}\nA cópia é a campanha inteira, com os seus segredos. Se precisar recuperar, abra a mesa no VTT e escolha uma abaixo. Ela chega como um arquivo, e nada muda até você importar.`,
      ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        lista.slice(0, MAX_BOTOES).map((c) =>
          new ButtonBuilder()
            .setCustomId([PREFIXO, 'copia', String(c.em)].join(SEP))
            .setLabel(`Mandar a de ${DATA_DA_COPIA.format(c.em)}`)
            .setStyle(ButtonStyle.Secondary),
        ),
      ),
    ],
  });
}

async function mandarCopia(i: Botao, s: Servicos, em: number): Promise<void> {
  exigirMestre(i, s);
  const copia = s.copias.listar(i.guildId).find((c) => c.em === em);
  if (!copia) throw new ErroUsuario('Essa cópia não existe mais. Use `/mesa copias` de novo.');
  const abertas = mesasAbertas(i.guildId, s);
  const destino =
    abertas.length > 1
      ? abertas.find(({ mesa }) => apelidoDaMesa(mesa.nome) === copia.mesa)
      : abertas[0];
  const envio = destino && s.mesasVtt.copiaDe(destino.mesa.mesa);
  if (!envio) {
    throw new ErroUsuario(
      'Abra no VTT a mesa que vai receber a cópia, ligada ao Discord e aberta para a internet, e tente de novo.',
    );
  }
  await i.deferReply(EFEMERO);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mesa.copia',
    alvo: destino.mesa.nome,
  });
  let arquivo: string;
  try {
    arquivo = await envio.enviar(copia);
  } catch (erro) {
    s.log.warn('não consegui mandar a cópia da campanha', { mesa: destino.mesa.mesa, erro });
    throw new ErroUsuario(
      'A cópia não chegou ao VTT. Confira se a mesa continua aberta e tente de novo.',
    );
  }
  await responder(i, {
    embeds: [
      embed('💾 A cópia chegou ao VTT', COR.sucesso).setDescription(
        `No computador do VTT, o arquivo está em \`vtt/data/copias/${arquivo}\`. Para usar, abra **Campanha** no VTT, clique em **Importar** e escolha esse arquivo.`,
      ),
    ],
  });
}

function sessaoDoServidor(
  i: Botao | Formulario,
  s: Servicos,
): { sessao: SessaoVtt; mesa: MesaVtt } {
  const sessao = s.dados.sessoes.obter(Number(i.customId.split(SEP)[2]));
  const mesa = s.dados.mesas.doServidor(i.guildId).find((m) => m.mesa === sessao?.mesa);
  if (!sessao || !mesa) throw new ErroUsuario('Essa sessão não está mais guardada.');
  return { sessao, mesa };
}

async function contarSessao(i: Formulario, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const { sessao, mesa } = sessaoDoServidor(i, s);
  const texto = i.fields.getTextInputValue(CAMPO_DA_HISTORIA).trim();
  await i.deferReply(EFEMERO);
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'mesa.resumo',
    alvo: mesa.nome,
  });
  const contada = s.mesasVtt.sessaoDe(mesa.mesa)?.contar(sessao.id, texto, i.user.id);
  const publicou = await contada?.then(
    () => true,
    (erro: unknown) => {
      s.log.warn('não consegui publicar o resumo da sessão', { mesa: mesa.mesa, erro });
      return false;
    },
  );
  if (publicou === undefined) throw new ErroUsuario('Essa mesa não está ligada agora.');
  const guardado = texto
    ? 'O Oráculo já pode contar isso a quem perguntar.'
    : 'O Oráculo esqueceu o resumo dessa sessão.';
  await responder(i, {
    embeds: [
      embed(texto ? '📖 Resumo guardado' : '🧹 Resumo apagado', COR.sucesso).setDescription(
        publicou ? guardado : `${guardado} Só não consegui atualizar a mensagem no canal da mesa.`,
      ),
    ],
  });
}

const ACOES: Record<string, (i: Interacao, s: Servicos) => Promise<void>> = {
  conectar,
  ver,
  entrar,
  historico,
  resumo,
  copias,
  desconectar,
};

export const mesaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('mesa')
    .setDescription('Mesas do VTT: ver quais estão abertas, entrar e ligar ao Discord')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc.setName('ver').setDescription('Mostra as mesas do VTT e quais estão abertas agora'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('entrar')
        .setDescription('Recebe um link só seu, que já abre o VTT com o seu personagem')
        .addStringOption((o) =>
          o
            .setName('mesa')
            .setDescription('Nome da mesa (se vazio, o bot mostra as que estão abertas)')
            .setMaxLength(MAX_NOME)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('historico')
        .setDescription('Mostra as últimas rolagens públicas de uma mesa')
        .addStringOption((o) =>
          o
            .setName('mesa')
            .setDescription('Nome da mesa')
            .setRequired(true)
            .setMaxLength(MAX_NOME)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('resumo')
        .setDescription(
          'Só o mestre: conta o que aconteceu na última sessão, no canal e ao Oráculo',
        )
        .addStringOption((o) =>
          o
            .setName('mesa')
            .setDescription('Nome da mesa (se vazio, usa a última que abriu)')
            .setMaxLength(MAX_NOME)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('copias')
        .setDescription('Só o mestre: mostra as cópias da campanha e manda uma de volta ao VTT'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('conectar')
        .setDescription('Só o mestre: liga uma mesa do VTT a este servidor')
        .addStringOption((o) =>
          o
            .setName('nome')
            .setDescription('Nome da mesa, como Quinta')
            .setRequired(true)
            .setMaxLength(MAX_NOME),
        )
        .addChannelOption((o) =>
          o
            .setName('canal')
            .setDescription('Canal das rolagens do VTT (se vazio, usa este canal)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('desconectar')
        .setDescription('Só o mestre: desliga uma mesa do VTT deste servidor')
        .addStringOption((o) =>
          o
            .setName('mesa')
            .setDescription('Nome da mesa')
            .setRequired(true)
            .setMaxLength(MAX_NOME)
            .setAutocomplete(true),
        ),
    )
    .toJSON(),

  async executar(i, s) {
    await ACOES[i.options.getSubcommand()]?.(i, s);
  },

  async autocompletar(i, s) {
    const mesas =
      i.options.getSubcommand() === 'entrar'
        ? mesasAbertas(i.guildId, s).map(({ mesa }) => mesa)
        : s.dados.mesas.doServidor(i.guildId);
    await responderOpcoes(
      i,
      filtrarNomes(
        mesas.map((m) => m.nome),
        i.options.getFocused(),
      ),
    );
  },

  formularios: { prefixo: PREFIXO, executar: contarSessao },

  botoes: {
    prefixo: PREFIXO,
    async executar(i, s) {
      const [, acao, id] = i.customId.split(SEP);
      if (acao === 'resumo') {
        exigirMestre(i, s);
        await i.showModal(formularioDaSessao(sessaoDoServidor(i, s).sessao));
        return;
      }
      if (acao === 'copia') {
        await mandarCopia(i, s, Number(id));
        return;
      }
      exigirJogador(i, s);
      const mesa = s.dados.mesas.doServidor(i.guildId).find((m) => m.mesa === id);
      if (!mesa) throw new ErroUsuario('Essa mesa não está mais ligada a este servidor.');
      await entregarLink(i, s, mesa);
    },
  },
};
