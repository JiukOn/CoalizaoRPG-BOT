import {
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { lerParticipantes, MAXIMO_PARTICIPANTES, proximoTurno } from '../../core/iniciativa.ts';
import { ordenarIniciativa, rolarIniciativa, type EntradaIniciativa } from '../../core/testes.ts';
import { ehProvedor, SEGREDO_IA } from '../../oraculo/index.ts';
import { ProvedorAutomatico } from '../../oraculo/provedores/index.ts';
import { NOME_PROVEDOR, PROVEDORES } from '../../oraculo/provedores/tipos.ts';
import type { EstadoIniciativa } from '../../storage/registros.ts';
import {
  adiar,
  exigirJogador,
  exigirMestre,
  personagemAtivo,
  responder,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { extrairPlanilhaId, planilhaDoServidor, type Servicos } from '../servicos.ts';
import { COR, embed, seguro, sinal } from '../visual.ts';

// ---------------------------------------------------------------------------
// /iniciativa
// ---------------------------------------------------------------------------

export function textoIniciativa(estado: Pick<EstadoIniciativa, 'participantes' | 'turno'>): string {
  return estado.participantes
    .map((p, n) => {
      const marca = n === estado.turno ? '▶️' : `\`${String(n + 1).padStart(2)}\``;
      return `${marca} **${seguro(p.nome)}** — ${p.resultado} _(d20 ${p.rolagem} ${sinal(p.bonus)})_`;
    })
    .join('\n');
}

function mostrar(
  i: Interacao,
  estado: Pick<EstadoIniciativa, 'participantes' | 'turno'>,
  titulo: string,
) {
  const atual = estado.participantes[estado.turno];
  return responder(i, {
    embeds: [
      embed(`⚔️ ${titulo}`)
        .setDescription(textoIniciativa(estado) || 'Ninguém na iniciativa.')
        .setFooter({
          text: atual ? `Vez de ${atual.nome}` : 'Use /iniciativa entrar ou adicionar',
        }),
    ],
  });
}

function estadoOuErro(i: Interacao, s: Servicos): EstadoIniciativa {
  const e = s.dados.iniciativas.obter(i.guildId, i.channelId);
  if (!e)
    throw new ErroUsuario(
      'Não há iniciativa neste canal. O mestre pode usar `/iniciativa iniciar`.',
    );
  return e;
}

/** Insere mantendo a ordem e sem mudar de quem é a vez. */
function inserir(
  estado: EstadoIniciativa,
  novos: EntradaIniciativa[],
): Omit<EstadoIniciativa, 'atualizadoEm'> {
  const daVez = estado.participantes[estado.turno];
  const semRepetir = estado.participantes.filter((p) => !novos.some((n) => n.nome === p.nome));
  if (semRepetir.length + novos.length > MAXIMO_PARTICIPANTES) {
    throw new ErroUsuario(`A iniciativa aceita até ${MAXIMO_PARTICIPANTES} participantes.`);
  }
  const participantes = ordenarIniciativa([...semRepetir, ...novos]);
  const turno = daVez
    ? Math.max(
        0,
        participantes.findIndex((p) => p.nome === daVez.nome),
      )
    : 0;
  return { participantes, turno };
}

export const iniciativaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('iniciativa')
    .setDescription('Ordem de combate deste canal')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('iniciar')
        .setDescription('(Mestre) Começa um combate novo neste canal')
        .addStringOption((o) =>
          o.setName('inimigos').setDescription('Ex.: Lobo +2, Goblin -1, Orc').setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('entrar').setDescription('Rola a iniciativa do seu personagem (d20 + DEX)'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('adicionar')
        .setDescription('(Mestre) Adiciona participantes')
        .addStringOption((o) =>
          o
            .setName('participantes')
            .setDescription('Ex.: Lobo +2, Goblin -1')
            .setRequired(true)
            .setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('remover')
        .setDescription('(Mestre) Tira alguém da iniciativa')
        .addStringOption((o) => o.setName('nome').setDescription('Nome').setRequired(true)),
    )
    .addSubcommand((sc) => sc.setName('proximo').setDescription('(Mestre) Passa a vez'))
    .addSubcommand((sc) => sc.setName('ver').setDescription('Mostra a ordem atual'))
    .addSubcommand((sc) => sc.setName('encerrar').setDescription('(Mestre) Termina o combate'))
    .toJSON(),

  async executar(i, s) {
    const sub = i.options.getSubcommand();
    const ini = s.dados.iniciativas;

    if (sub === 'ver') return mostrar(i, estadoOuErro(i, s), 'Iniciativa');

    if (sub === 'entrar') {
      exigirJogador(i, s);
      const v = personagemAtivo(i, s);
      const estado = estadoOuErro(i, s);
      await adiar(i);
      const ficha = await s.fichas(i.guildId).buscarFicha(v.aba);
      const nome = ficha.apelido ?? ficha.nome ?? ficha.aba;
      const entrada = rolarIniciativa({ nome, bonus: ficha.atributos.DEX.bonus });
      const novo = inserir(estado, [entrada]);
      ini.salvar(i.guildId, i.channelId, novo);
      return mostrar(i, novo, `${nome} entrou: ${entrada.resultado}`);
    }

    exigirMestre(i, s);

    if (sub === 'iniciar') {
      const texto = i.options.getString('inimigos');
      const inimigos = texto ? lerParticipantes(texto) : [];
      if (!inimigos)
        throw new ErroUsuario('Lista inválida. Use algo como `Lobo +2, Goblin -1, Orc`.');
      const participantes = ordenarIniciativa(inimigos.map((p) => rolarIniciativa(p)));
      ini.salvar(i.guildId, i.channelId, { participantes, turno: 0 });
      return mostrar(
        i,
        { participantes, turno: 0 },
        'Combate iniciado! Jogadores: `/iniciativa entrar`',
      );
    }

    if (sub === 'adicionar') {
      const lista = lerParticipantes(i.options.getString('participantes', true));
      if (!lista) throw new ErroUsuario('Lista inválida. Use algo como `Lobo +2, Goblin -1`.');
      const novo = inserir(
        estadoOuErro(i, s),
        lista.map((p) => rolarIniciativa(p)),
      );
      ini.salvar(i.guildId, i.channelId, novo);
      return mostrar(i, novo, 'Iniciativa atualizada');
    }

    if (sub === 'remover') {
      const estado = estadoOuErro(i, s);
      const nome = i.options.getString('nome', true).toLowerCase();
      const indice = estado.participantes.findIndex((p) => p.nome.toLowerCase() === nome);
      if (indice < 0) throw new ErroUsuario('Ninguém com esse nome na iniciativa.');
      const participantes = estado.participantes.filter((_, n) => n !== indice);
      let turno = indice < estado.turno ? estado.turno - 1 : estado.turno;
      if (turno >= participantes.length) turno = 0;
      ini.salvar(i.guildId, i.channelId, { participantes, turno });
      return mostrar(i, { participantes, turno }, 'Iniciativa atualizada');
    }

    if (sub === 'proximo') {
      const estado = estadoOuErro(i, s);
      const { turno, novaRodada } = proximoTurno(estado.turno, estado.participantes.length);
      ini.salvar(i.guildId, i.channelId, { participantes: estado.participantes, turno });
      return mostrar(
        i,
        { participantes: estado.participantes, turno },
        novaRodada ? 'Nova rodada!' : 'Próximo',
      );
    }

    if (sub === 'encerrar') {
      if (!ini.encerrar(i.guildId, i.channelId))
        throw new ErroUsuario('Não há iniciativa neste canal.');
      return responder(i, { embeds: [embed('🏁 Combate encerrado', COR.neutro)] });
    }
  },
};

// ---------------------------------------------------------------------------
// /configurar
// ---------------------------------------------------------------------------

export const configurarCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('configurar')
    .setDescription('(Admin) Configura o bot neste servidor')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sc) => sc.setName('ver').setDescription('Mostra a configuração atual'))
    .addSubcommand((sc) =>
      sc
        .setName('planilha')
        .setDescription('Define a planilha de fichas')
        .addStringOption((o) =>
          o
            .setName('link')
            .setDescription('Link ou ID da planilha do Google')
            .setRequired(true)
            .setMaxLength(300),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('cargos')
        .setDescription('Define os cargos de jogador e de mestre')
        .addRoleOption((o) => o.setName('mestre').setDescription('Cargo de mestre'))
        .addRoleOption((o) =>
          o.setName('jogador').setDescription('Cargo de jogador (vazio = todos jogam)'),
        )
        .addBooleanOption((o) =>
          o.setName('limpar').setDescription('Remove os dois cargos configurados'),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('oraculo')
        .setDescription('Canal onde o Oráculo responde (vazio = qualquer canal)')
        .addChannelOption((o) =>
          o.setName('canal').setDescription('Canal').addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('ia')
        .setDescription('Define a chave de IA do Oráculo; ela é testada e guardada cifrada')
        .addStringOption((o) =>
          o
            .setName('provedor')
            .setDescription('Provedor da IA, ou remover a chave')
            .setRequired(true)
            .addChoices(...PROVEDORES.map((p) => ({ name: NOME_PROVEDOR[p], value: p })), {
              name: 'Remover chave',
              value: 'remover',
            }),
        )
        .addStringOption((o) => o.setName('chave').setDescription('Chave da API').setMaxLength(400))
        .addStringOption((o) =>
          o
            .setName('modelo')
            .setDescription(
              'Modelo preferido (Azure: deployment). Vazio = o bot escolhe o mais leve e novo',
            )
            .setMaxLength(100),
        )
        .addStringOption((o) =>
          o
            .setName('endpoint')
            .setDescription('Só Azure: https://<recurso>.openai.azure.com')
            .setMaxLength(200),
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
      if (!id) throw new ErroUsuario('Não reconheci o link. Cole o endereço completo da planilha.');
      await adiar(i, true);
      const repo = s.fichasDaPlanilha(id);
      let fichas: string[];
      let problemas: Awaited<ReturnType<typeof repo.validarAbas>>;
      try {
        fichas = await repo.listarPersonagens();
        problemas = await repo.validarAbas();
      } catch {
        throw new ErroUsuario(
          `Não consegui abrir essa planilha. Compartilhe-a (como Editor) com \`${s.emailContaServico}\` e tente de novo.`,
        );
      }
      srv.alterar(i.guildId, { planilhaId: id });
      registrar('config.planilha', { planilha: id });
      const avisos = problemas
        .slice(0, 10)
        .map((p) => `• **${seguro(p.aba)}**: ${seguro(p.avisos[0] ?? '')}`)
        .join('\n');
      await responder(i, {
        embeds: [
          embed('📄 Planilha configurada', COR.sucesso).setDescription(
            `Encontrei **${fichas.length}** fichas.${avisos ? `\n\nAbas fora do layout esperado:\n${avisos}` : ''}`,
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

    if (sub === 'ia') {
      await configurarIa(i, s, registrar);
      return;
    }

    if (sub === 'oraculo') {
      const canal = i.options.getChannel('canal');
      srv.alterar(i.guildId, { canalOraculo: canal?.id ?? null });
      registrar('config.oraculo', { canal: canal?.id ?? null });
    }

    const c = srv.obter(i.guildId);
    const planilha = planilhaDoServidor(i.guildId, c?.planilhaId, s.env);
    await responder(i, {
      privado: true,
      embeds: [
        embed('⚙️ Configuração').addFields(
          {
            name: 'Planilha',
            value: planilha ? `\`${planilha}\`${c?.planilhaId ? '' : ' (padrão)'}` : 'não definida',
          },
          {
            name: 'Cargo de mestre',
            value: c?.cargoMestre ? `<@&${c.cargoMestre}>` : 'quem gerencia o servidor',
            inline: true,
          },
          {
            name: 'Cargo de jogador',
            value: c?.cargoJogador ? `<@&${c.cargoJogador}>` : 'todos',
            inline: true,
          },
          {
            name: 'Canal do Oráculo',
            value: c?.canalOraculo ? `<#${c.canalOraculo}>` : 'qualquer',
            inline: true,
          },
          { name: 'IA do Oráculo', value: descreverIa(i.guildId, s), inline: true },
          { name: 'Conta de serviço', value: `\`${s.emailContaServico}\`` },
        ),
      ],
    });
  },
};

function descreverIa(guildId: string, s: Servicos): string {
  const cofre = s.oraculo.cofreAtivo;
  if (!cofre) return 'desligada (falta ORACULO_CHAVE_MESTRA no bot)';
  const c = s.dados.servidores.obter(guildId);
  const r = cofre.resumo(guildId, SEGREDO_IA);
  if (!ehProvedor(c?.provedorIa) || !r) return 'não configurada';
  const modelo = c.modeloIa
    ? `\`${c.modeloIa}\` (com reserva automática)`
    : 'modelo escolhido automaticamente';
  return `${NOME_PROVEDOR[c.provedorIa]} · ${modelo} · chave …${r.final}`;
}

async function configurarIa(
  i: Interacao,
  s: Servicos,
  registrar: (acao: string, detalhes: Record<string, unknown>) => void,
): Promise<void> {
  const cofre = s.oraculo.cofreAtivo;
  if (!cofre) {
    throw new ErroUsuario(
      'O Oráculo está desligado neste bot (falta a chave mestra no servidor do bot).',
    );
  }
  const provedor = i.options.getString('provedor', true);
  await adiar(i, true);

  if (provedor === 'remover') {
    cofre.apagar(i.guildId, SEGREDO_IA);
    s.dados.servidores.alterar(i.guildId, { provedorIa: null, modeloIa: null });
    registrar('config.ia.remover', {});
    await responder(i, { content: '🔮 Chave de IA removida. O Oráculo adormeceu.' });
    return;
  }
  if (!ehProvedor(provedor)) throw new ErroUsuario('Provedor desconhecido.');
  const chave = i.options.getString('chave')?.trim();
  if (!chave) throw new ErroUsuario('Informe a chave da API.');
  const modelo = i.options.getString('modelo')?.trim() || null;
  const endpoint = i.options.getString('endpoint')?.trim();
  if (provedor === 'azure' && !endpoint) {
    throw new ErroUsuario(
      'No Azure, informe o endpoint do recurso (o deployment em `modelo` é opcional).',
    );
  }
  const cred = { chave, ...(endpoint ? { endpoint } : {}) };

  // Testa antes de guardar: uma chave errada nunca fica salva.
  const p = s.oraculo.criarProvedor(provedor, cred, modelo);
  await p.testar();
  const fila = p instanceof ProvedorAutomatico ? (await p.candidatos()).slice(0, 3) : [];

  cofre.guardar(i.guildId, SEGREDO_IA, cred, i.user.id);
  s.dados.servidores.alterar(i.guildId, { provedorIa: provedor, modeloIa: modelo });
  registrar('config.ia', { provedor, modelo, final: chave.slice(-4) });
  const ordem = fila.length
    ? `\nOrdem de tentativa: ${fila.map((m) => `\`${m}\``).join(' → ')}${modelo ? '' : ' (escolha automática)'}. Se um modelo estiver fora do ar, o Oráculo passa para o próximo.`
    : '';
  await responder(i, {
    embeds: [
      embed('🔮 Oráculo desperto', COR.sucesso).setDescription(
        `Chave testada e guardada cifrada. Provedor: **${NOME_PROVEDOR[provedor]}**, chave terminada em \`${chave.slice(-4)}\`.${ordem}`,
      ),
    ],
  });
}
