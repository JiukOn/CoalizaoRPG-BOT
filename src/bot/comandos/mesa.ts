import {
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { adiar, responder, type Comando } from '../comando.ts';
import { PERMISSOES_AVISO } from '../avisos.ts';
import { ErroUsuario } from '../erros.ts';
import { extrairPlanilhaId, motivoPlanilhaRecusada, planilhaDoServidor } from '../servicos.ts';
import { COR, embed, seguro } from '../visual.ts';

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
