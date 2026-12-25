import {
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import {
  lerParticipantes,
  MAXIMO_PARTICIPANTES,
  numerarRepetidos,
  proximoTurno,
} from '../../core/iniciativa.ts';
import { ordenarIniciativa, rolarIniciativa, type EntradaIniciativa } from '../../core/testes.ts';
import { chaveBusca } from '../../core/text.ts';
import type { EstadoIniciativa } from '../../storage/registros.ts';
import {
  adiar,
  aguardar,
  exigirJogador,
  exigirMestre,
  personagemAtivo,
  responder,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { PERMISSOES_AVISO } from '../avisos.ts';
import { ErroUsuario } from '../erros.ts';
import {
  extrairPlanilhaId,
  motivoPlanilhaRecusada,
  planilhaDoServidor,
  type Servicos,
} from '../servicos.ts';
import { COR, embed, seguro, sinal } from '../visual.ts';

// ---------------------------------------------------------------------------
// /iniciativa
// ---------------------------------------------------------------------------

const ANTES_DO_PRIMEIRO_TURNO = -1;

const posicaoDaVez = (turno: number) => Math.max(turno, 0);

export function textoIniciativa(estado: Pick<EstadoIniciativa, 'participantes' | 'turno'>): string {
  return estado.participantes
    .map((p, n) => {
      const marca = n === posicaoDaVez(estado.turno) ? '▶️' : `\`${String(n + 1).padStart(2)}\``;
      return `${marca} **${seguro(p.nome)}**: ${p.resultado} *(d20 ${p.rolagem} ${sinal(p.bonus)})*`;
    })
    .join('\n');
}

function mostrar(
  i: Interacao,
  estado: Pick<EstadoIniciativa, 'participantes' | 'turno'>,
  titulo: string,
) {
  const atual = estado.participantes[posicaoDaVez(estado.turno)];
  return responder(i, {
    embeds: [
      embed(`⚔️ ${titulo}`)
        .setDescription(textoIniciativa(estado) || 'Ninguém na iniciativa ainda.')
        .setFooter({
          text: atual
            ? `Vez de ${atual.nome}`
            : 'Jogadores entram com /iniciativa entrar; o mestre adiciona inimigos com /iniciativa adicionar',
        }),
    ],
  });
}

function estadoOuErro(i: Interacao, s: Servicos): EstadoIniciativa {
  const e = s.dados.iniciativas.obter(i.guildId, i.channelId);
  if (!e)
    throw new ErroUsuario(
      'Não há combate neste canal. O mestre começa um com `/iniciativa iniciar`.',
    );
  return e;
}

/** Já há alguém com esse nome na iniciativa (sem diferenciar acento e caixa). */
export function estaNaIniciativa(
  estado: Pick<EstadoIniciativa, 'participantes'>,
  nome: string,
): boolean {
  const chave = chaveBusca(nome);
  return estado.participantes.some((p) => chaveBusca(p.nome) === chave);
}

/** Insere mantendo a ordem e sem mudar de quem é a vez. */
function inserir(
  estado: EstadoIniciativa,
  novos: EntradaIniciativa[],
): Omit<EstadoIniciativa, 'atualizadoEm'> {
  const daVez = estado.participantes[estado.turno];
  if (estado.participantes.length + novos.length > MAXIMO_PARTICIPANTES) {
    throw new ErroUsuario(`A iniciativa aceita no máximo ${MAXIMO_PARTICIPANTES} participantes.`);
  }
  const participantes = ordenarIniciativa([
    ...estado.participantes,
    ...numerarRepetidos(novos, estado.participantes),
  ]);
  const turno = daVez ? participantes.indexOf(daVez) : ANTES_DO_PRIMEIRO_TURNO;
  return { participantes, turno };
}

export const iniciativaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('iniciativa')
    .setDescription('Controla a ordem dos turnos de combate neste canal')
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
        .setName('remover')
        .setDescription('Só o mestre: tira alguém da ordem de combate')
        .addStringOption((o) =>
          o.setName('nome').setDescription('Nome como aparece na iniciativa').setRequired(true),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('proximo').setDescription('Só o mestre: passa a vez para o próximo da ordem'),
    )
    .addSubcommand((sc) =>
      sc.setName('ver').setDescription('Mostra a ordem de combate e de quem é a vez'),
    )
    .addSubcommand((sc) =>
      sc.setName('encerrar').setDescription('Só o mestre: termina o combate deste canal'),
    )
    .toJSON(),

  async executar(i, s) {
    const sub = i.options.getSubcommand();
    const ini = s.dados.iniciativas;

    if (sub === 'ver') return mostrar(i, estadoOuErro(i, s), 'Iniciativa');

    if (sub === 'entrar') {
      exigirJogador(i, s);
      const v = personagemAtivo(i, s);
      estadoOuErro(i, s); // falha rápido, antes de consultar a planilha
      const ficha = await aguardar(i, s.fichas(i.guildId).buscarFicha(v.aba));
      const nome = ficha.apelido ?? ficha.nome ?? ficha.aba;
      // Relê só agora: outros jogadores podem ter entrado enquanto a planilha respondia, e daqui
      // até salvar não há nenhum await, então ninguém é sobrescrito.
      const estado = estadoOuErro(i, s);
      if (estaNaIniciativa(estado, nome)) {
        throw new ErroUsuario(
          `${nome} já está na iniciativa. Para rolar de novo, peça ao mestre para tirar você com /iniciativa remover.`,
        );
      }
      const entrada = rolarIniciativa({ nome, bonus: ficha.atributos.DEX.bonus });
      const novo = inserir(estado, [entrada]);
      ini.salvar(i.guildId, i.channelId, novo);
      return mostrar(i, novo, `${nome} entrou com ${entrada.resultado}`);
    }

    exigirMestre(i, s);

    if (sub === 'iniciar') {
      const texto = i.options.getString('inimigos');
      const inimigos = texto ? lerParticipantes(texto) : [];
      if (!inimigos)
        throw new ErroUsuario(
          'Não entendi a lista. Separe os nomes por vírgula e coloque o bônus depois do nome, como `Lobo +2, Goblin +1, Orc`.',
        );
      const participantes = ordenarIniciativa(
        numerarRepetidos(inimigos).map((p) => rolarIniciativa(p)),
      );
      const turno = ANTES_DO_PRIMEIRO_TURNO;
      ini.salvar(i.guildId, i.channelId, { participantes, turno });
      return mostrar(
        i,
        { participantes, turno },
        'Combate iniciado. Jogadores, usem /iniciativa entrar',
      );
    }

    if (sub === 'adicionar') {
      const lista = lerParticipantes(i.options.getString('participantes', true));
      if (!lista) {
        throw new ErroUsuario(
          'Não entendi a lista. Separe os nomes por vírgula e coloque o bônus depois do nome, como `Lobo +2, Goblin +1`.',
        );
      }
      const novo = inserir(
        estadoOuErro(i, s),
        lista.map((p) => rolarIniciativa(p)),
      );
      ini.salvar(i.guildId, i.channelId, novo);
      return mostrar(i, novo, 'Iniciativa atualizada');
    }

    if (sub === 'remover') {
      const estado = estadoOuErro(i, s);
      const nome = chaveBusca(i.options.getString('nome', true));
      const indice = estado.participantes.findIndex((p) => chaveBusca(p.nome) === nome);
      if (indice < 0) throw new ErroUsuario('Não há ninguém com esse nome na iniciativa.');
      const participantes = estado.participantes.filter((_, n) => n !== indice);
      let turno = indice < estado.turno ? estado.turno - 1 : estado.turno;
      if (participantes.length === 0) turno = ANTES_DO_PRIMEIRO_TURNO;
      else if (turno >= participantes.length) turno = 0;
      ini.salvar(i.guildId, i.channelId, { participantes, turno });
      return mostrar(i, { participantes, turno }, 'Iniciativa atualizada');
    }

    if (sub === 'proximo') {
      const estado = estadoOuErro(i, s);
      if (estado.participantes.length === 0) {
        throw new ErroUsuario(
          'Ninguém entrou na iniciativa ainda. Os jogadores entram com `/iniciativa entrar` e o mestre coloca inimigos com `/iniciativa adicionar`.',
        );
      }
      const { turno, novaRodada } = proximoTurno(
        posicaoDaVez(estado.turno),
        estado.participantes.length,
      );
      ini.salvar(i.guildId, i.channelId, { participantes: estado.participantes, turno });
      return mostrar(
        i,
        { participantes: estado.participantes, turno },
        novaRodada ? 'Nova rodada' : 'Próximo turno',
      );
    }

    if (sub === 'encerrar') {
      if (!ini.encerrar(i.guildId, i.channelId))
        throw new ErroUsuario('Não há combate neste canal.');
      return responder(i, {
        embeds: [
          embed('🏁 Combate encerrado', COR.neutro).setDescription(
            'A ordem de iniciativa deste canal foi apagada.',
          ),
        ],
      });
    }
  },
};

// ---------------------------------------------------------------------------
// /configurar
// ---------------------------------------------------------------------------

export const configurarCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('configurar')
    .setDescription('Só administradores: configura o bot neste servidor')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sc) =>
      sc.setName('ver').setDescription('Mostra a configuração atual do servidor'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('planilha')
        .setDescription('Define a planilha do Google com as fichas deste servidor')
        .addStringOption((o) =>
          o
            .setName('link')
            .setDescription('Link ou ID da planilha')
            .setRequired(true)
            .setMaxLength(300),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('cargos')
        .setDescription('Define quais cargos contam como mestre e como jogador')
        .addRoleOption((o) => o.setName('mestre').setDescription('Cargo de quem mestra'))
        .addRoleOption((o) =>
          o.setName('jogador').setDescription('Cargo de quem joga (se vazio, todos podem jogar)'),
        )
        .addBooleanOption((o) =>
          o.setName('limpar').setDescription('Apaga os dois cargos configurados'),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('oraculo')
        .setDescription('Escolhe o canal do Oráculo (se vazio, ele responde em qualquer canal)')
        .addChannelOption((o) =>
          o
            .setName('canal')
            .setDescription('Canal de texto do Oráculo')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('avisos')
        .setDescription(
          'Canal dos avisos ao mestre (se vazio, vão por privado ao dono do servidor)',
        )
        .addChannelOption((o) =>
          o
            .setName('canal')
            .setDescription('Canal que só o mestre vê')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .toJSON(),

  async executar(i, s) {
    // A permissão padrão já restringe; conferimos de novo porque o servidor pode mudá-la.
    if (!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      throw new ErroUsuario('Só quem pode gerenciar o servidor usa este comando.');
    }
    const sub = i.options.getSubcommand();
    const srv = s.dados.servidores;
    const registrar = (acao: string, detalhes: Record<string, unknown>) => {
      s.dados.auditoria.registrar({ guildId: i.guildId, usuarioId: i.user.id, acao, detalhes });
    };

    if (sub === 'planilha') {
      const id = extrairPlanilhaId(i.options.getString('link', true));
      if (!id) {
        throw new ErroUsuario(
          'Não reconheci esse link. Cole o endereço completo da planilha, copiado da barra do navegador.',
        );
      }
      const recusada = () =>
        motivoPlanilhaRecusada(i.guildId, id, s.env, srv.planilhaEmUsoPorOutro(id, i.guildId));
      // Confere antes de abrir a planilha, para não revelar nada de uma planilha alheia.
      const motivo = recusada();
      if (motivo) throw new ErroUsuario(motivo);
      await adiar(i, true);
      const repo = s.fichasDaPlanilha(id);
      let fichas: string[];
      let problemas: Awaited<ReturnType<typeof repo.validarAbas>>;
      try {
        fichas = await repo.listarPersonagens();
        problemas = await repo.validarAbas();
      } catch {
        throw new ErroUsuario(
          `Não consegui abrir essa planilha. Compartilhe a planilha como Editor com \`${s.emailContaServico}\` e tente de novo.`,
        );
      }
      // De novo, sem nenhum await até gravar: outro servidor pode ter pego a planilha enquanto líamos.
      const motivoAgora = recusada();
      if (motivoAgora) throw new ErroUsuario(motivoAgora);
      srv.alterar(i.guildId, { planilhaId: id });
      registrar('config.planilha', { planilha: id });
      const avisos = problemas
        .slice(0, 10)
        .map((p) => `• **${seguro(p.aba)}**: ${seguro(p.avisos[0] ?? '')}`)
        .join('\n');
      await responder(i, {
        embeds: [
          embed('📄 Planilha conectada', COR.sucesso).setDescription(
            `Encontrei **${fichas.length}** ${fichas.length === 1 ? 'ficha' : 'fichas'}.${avisos ? `\n\nEstas abas não seguem o modelo esperado e podem ser lidas errado:\n${avisos}` : ''}`,
          ),
        ],
      });
      return;
    }

    if (sub === 'cargos') {
      const limpar = i.options.getBoolean('limpar') ?? false;
      const mestre = i.options.getRole('mestre');
      const jogador = i.options.getRole('jogador');
      const c = srv.alterar(
        i.guildId,
        limpar
          ? { cargoMestre: null, cargoJogador: null }
          : {
              ...(mestre ? { cargoMestre: mestre.id } : {}),
              ...(jogador ? { cargoJogador: jogador.id } : {}),
            },
      );
      registrar('config.cargos', { mestre: c.cargoMestre, jogador: c.cargoJogador });
    }

    if (sub === 'oraculo') {
      const canal = i.options.getChannel('canal');
      srv.alterar(i.guildId, { canalOraculo: canal?.id ?? null });
      registrar('config.oraculo', { canal: canal?.id ?? null });
    }

    if (sub === 'avisos') {
      const canal = i.options.getChannel('canal', false, [ChannelType.GuildText]);
      const eu = i.guild.members.me;
      if (canal && !(eu && canal.permissionsFor(eu).has(PERMISSOES_AVISO))) {
        throw new ErroUsuario(
          `Não consigo escrever em <#${canal.id}>. Nas permissões do canal, libere para o bot: ver canal, enviar mensagens e inserir links.`,
        );
      }
      srv.alterar(i.guildId, { canalAvisos: canal?.id ?? null });
      registrar('config.avisos', { canal: canal?.id ?? null });
    }

    const c = srv.obter(i.guildId);
    const planilha = planilhaDoServidor(i.guildId, c?.planilhaId, s.env);
    await responder(i, {
      privado: true,
      embeds: [
        embed('⚙️ Configuração do servidor').addFields(
          {
            name: 'Planilha de fichas',
            value: planilha
              ? `\`${planilha}\`${c?.planilhaId ? '' : ' *(planilha padrão do grupo)*'}`
              : 'Nenhuma. Defina com `/configurar planilha`.',
          },
          {
            name: 'Cargo de mestre',
            value: c?.cargoMestre ? `<@&${c.cargoMestre}>` : 'Quem gerencia o servidor',
            inline: true,
          },
          {
            name: 'Cargo de jogador',
            value: c?.cargoJogador ? `<@&${c.cargoJogador}>` : 'Todos os membros',
            inline: true,
          },
          {
            name: 'Canal do Oráculo',
            value: c?.canalOraculo ? `<#${c.canalOraculo}>` : 'Qualquer canal',
            inline: true,
          },
          {
            name: 'Avisos ao mestre',
            value: c?.canalAvisos ? `<#${c.canalAvisos}>` : 'Por privado, ao dono do servidor',
            inline: true,
          },
          {
            name: 'IA do Oráculo',
            value: s.oraculo.disponivel
              ? 'Cada pessoa cadastra a própria chave com `/ia chave`. Nenhuma chave é do servidor nem é compartilhada.'
              : 'Desligada: o bot está sem a chave mestra do Oráculo.',
          },
          {
            name: 'Conta de serviço do Google',
            value: `\`${s.emailContaServico}\`\nCompartilhe a planilha com este endereço, como Editor.`,
          },
        ),
      ],
    });
  },
};
