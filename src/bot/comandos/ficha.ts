import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { ATRIBUTOS, NOME_ATRIBUTO, type Atributo } from '../../core/atributos.ts';
import { MAXIMO_POR_ATRIBUTO, PONTOS_INICIAIS, validarCriacao } from '../../core/criacao.ts';
import {
  CAMPOS_PRINCIPAL,
  COLUNAS_ATRIBUTO_EDITAVEIS,
  type CampoPrincipal,
  type ColunaAtributoEditavel,
} from '../../sheets/layout.ts';
import {
  adiar,
  exigirJogador,
  exigirMestre,
  papel,
  resolverPersonagem,
  responder,
  responderOpcoes,
  type Autocompletar,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { botoesFicha, lerIdBotaoFicha, paginaFicha, PREFIXO_FICHA } from '../fichaVisual.ts';
import type { Servicos } from '../servicos.ts';
import { COR, embed, seguro } from '../visual.ts';

export const NOME_CAMPO: Record<CampoPrincipal, string> = {
  nome: 'Nome',
  apelido: 'Apelido',
  idade: 'Idade',
  nivel: 'Nível',
  altura: 'Altura',
  especie: 'Espécie',
  xp: 'XP (atual/próximo)',
  personalidade: 'Personalidade',
  dinheiro: 'Dinheiro',
  aniversario: 'Aniversário (DD/MM)',
  fraseDeEfeito: 'Frase de efeito',
  aura: 'Aura',
  guilda: 'Guilda',
  historia1: 'História (linha 1)',
  historia2: 'História (linha 2)',
  tendencias: 'Tendências',
  efeito: 'Efeito',
  observacao: 'Observação',
  classe: 'Classe',
};

const CAMPOS_EDITAVEIS = (Object.keys(CAMPOS_PRINCIPAL) as CampoPrincipal[]).filter(
  (c) => CAMPOS_PRINCIPAL[c].permissao !== 'ninguem',
);

const NOME_COLUNA: Record<ColunaAtributoEditavel, string> = {
  multiplo: 'Múltiplo',
  base: 'Base',
  mais: 'Valor +',
  menos: 'Valor −',
};

/** Sugestões de personagem: todas as abas para o mestre; para jogadores, as próprias primeiro. */
export async function sugerirPersonagens(
  i: Autocompletar,
  s: Servicos,
  soMeus: boolean,
): Promise<void> {
  const termo = i.options.getFocused();
  const meus = s.dados.vinculos.personagens(i.guildId, i.user.id).map((v) => v.aba);
  if (soMeus && papel(i, s) !== 'mestre') {
    await responderOpcoes(
      i,
      meus.filter((a) => a.toLowerCase().includes(termo.toLowerCase())),
    );
    return;
  }
  const todas = await s.fichas(i.guildId).listarPersonagens();
  const t = termo.toLowerCase();
  await responderOpcoes(
    i,
    [...meus, ...todas].filter((a) => a.toLowerCase().includes(t)),
  );
}

function sugerirCatalogo(i: Autocompletar, s: Servicos): Promise<void> {
  const foco = i.options.getFocused(true);
  const termo = foco.value;
  const c = s.catalogo;
  const nomes: Record<string, () => string[]> = {
    especie: () => {
      // Híbridos: depois da barra, sugere a segunda espécie.
      const barra = termo.lastIndexOf('/');
      const antes = barra >= 0 ? termo.slice(0, barra) : null;
      return c.especiesIniciais
        .sugerir(termo.slice(barra + 1))
        .map((e) => (antes === null ? e.nome : `${antes.trim()}/${e.nome}`));
    },
    classe: () => c.classesIniciais.sugerir(termo).map((x) => x.classe),
    personalidade: () => c.personalidades.sugerir(termo).map((x) => x.nome),
    aura: () => c.auras.sugerir(termo).map((x) => x.nome),
    efeito: () => c.efeitosIniciais.sugerir(termo).map((x) => x.nome),
  };
  return responderOpcoes(i, nomes[foco.name]?.() ?? []);
}

async function ver(i: Interacao, s: Servicos): Promise<void> {
  await adiar(i, i.options.getBoolean('privado') ?? false);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem'), false);
  const ficha = await s.fichas(i.guildId).buscarFicha(aba);
  await responder(i, {
    embeds: [paginaFicha(ficha, 'resumo', s.catalogo)],
    components: botoesFicha(ficha.aba, 'resumo'),
  });
}

async function editar(i: Interacao, s: Servicos): Promise<void> {
  const p = exigirJogador(i, s);
  const campo = i.options.getString('campo', true) as CampoPrincipal;
  if (!CAMPOS_EDITAVEIS.includes(campo)) throw new ErroUsuario('Campo inválido.');
  await adiar(i, true);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem'), true);
  const repo = s.fichas(i.guildId);
  const antes = await repo.buscarFicha(aba).catch(() => null);
  const valor = await repo.editarCampo(
    aba,
    campo,
    i.options.getString('valor', true),
    p === 'mestre' ? 'mestre' : 'jogador',
  );
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'ficha.editar',
    alvo: aba,
    detalhes: { campo, de: antes ? valorAtual(antes, campo) : null, para: valor },
  });
  await responder(i, {
    embeds: [
      embed('✏️ Ficha atualizada', COR.sucesso).setDescription(
        `**${NOME_CAMPO[campo]}** de **${seguro(aba)}** agora é: ${seguro(String(valor))}`,
      ),
    ],
  });
}

function valorAtual(
  f: Awaited<ReturnType<ReturnType<Servicos['fichas']>['buscarFicha']>>,
  campo: CampoPrincipal,
): unknown {
  switch (campo) {
    case 'historia1':
    case 'historia2':
      return f.historia;
    case 'xp':
      return f.xp ? `${f.xp.atual}/${f.xp.proximo ?? ''}` : null;
    default:
      return f[campo];
  }
}

async function atributo(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  await adiar(i, true);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem', true), false);
  const atr = i.options.getString('atributo', true) as Atributo;
  const coluna = i.options.getString('coluna', true) as ColunaAtributoEditavel;
  const valor = i.options.getInteger('valor', true);
  if (!ATRIBUTOS.includes(atr) || !COLUNAS_ATRIBUTO_EDITAVEIS.includes(coluna)) {
    throw new ErroUsuario('Atributo ou coluna inválidos.');
  }
  await s.fichas(i.guildId).editarAtributo(aba, atr, coluna, valor, 'mestre');
  s.dados.auditoria.registrar({
    guildId: i.guildId,
    usuarioId: i.user.id,
    acao: 'ficha.atributo',
    alvo: aba,
    detalhes: { atributo: atr, coluna, para: valor },
  });
  await responder(i, {
    embeds: [
      embed('✏️ Atributo atualizado', COR.sucesso).setDescription(
        `**${atr}** (${NOME_COLUNA[coluna]}) de **${seguro(aba)}** agora é **${valor}**.`,
      ),
    ],
  });
}

/** Fichas que um jogador (não mestre) pode criar a cada 24 h. */
export const CRIACOES_POR_DIA = 2;
const JANELA_CRIACAO_MS = 24 * 60 * 60_000;

/** Criações em andamento, para dois `/ficha criar` ao mesmo tempo não passarem juntos pelo limite. */
const CRIANDO = new Set<string>();

/**
 * Por que o jogador não pode criar outra ficha agora, ou null. Cada ficha vira uma aba na
 * planilha, então o limite vale mesmo que ele desista do pedido (`/personagem sair`).
 */
export function motivoCriacaoBloqueada(o: {
  temPedidoPendente: boolean;
  criandoAgora: boolean;
  criadasNaJanela: number;
}): string | null {
  if (o.criandoAgora) return 'Sua ficha anterior ainda está sendo criada. Espere um instante.';
  if (o.temPedidoPendente) {
    return 'Você já tem um pedido de personagem aguardando o mestre. Espere a aprovação.';
  }
  if (o.criadasNaJanela >= CRIACOES_POR_DIA) {
    return `Você já criou ${CRIACOES_POR_DIA} fichas nas últimas 24 h. Tente amanhã ou peça ao mestre.`;
  }
  return null;
}

async function criar(i: Interacao, s: Servicos): Promise<void> {
  const p = exigirJogador(i, s);
  const chaveCriacao = `${i.guildId}|${i.user.id}`;
  if (p !== 'mestre') {
    const motivo = motivoCriacaoBloqueada({
      temPedidoPendente: s.dados.vinculos
        .pendentes(i.guildId)
        .some((v) => v.usuarioId === i.user.id),
      criandoAgora: CRIANDO.has(chaveCriacao),
      criadasNaJanela: s.dados.auditoria.contar(
        i.guildId,
        i.user.id,
        'ficha.criar',
        JANELA_CRIACAO_MS,
      ),
    });
    if (motivo) throw new ErroUsuario(motivo);
  }
  const atributos = Object.fromEntries(
    ATRIBUTOS.map((a) => [a, i.options.getInteger(a.toLowerCase(), true)]),
  ) as Record<Atributo, number>;
  const r = validarCriacao(
    {
      nome: i.options.getString('nome', true),
      idade: i.options.getInteger('idade', true),
      especie: i.options.getString('especie', true),
      classe: i.options.getString('classe', true),
      personalidade: i.options.getString('personalidade', true),
      aura: i.options.getString('aura', true),
      efeito: i.options.getString('efeito') ?? undefined,
      historia: i.options.getString('historia', true),
      atributos,
      aba: i.options.getString('aba') ?? undefined,
    },
    s.catalogo,
  );
  if (!r.ok) {
    await responder(i, {
      privado: true,
      embeds: [
        embed('Não deu para criar a ficha', COR.falha).setDescription(
          r.erros.map((e) => `• ${e}`).join('\n'),
        ),
      ],
    });
    return;
  }
  // Marcado antes do primeiro await: um segundo /ficha criar simultâneo já vê a criação em curso.
  CRIANDO.add(chaveCriacao);
  let aba: string;
  try {
    await adiar(i, true);
    aba = await s.fichas(i.guildId).criarFicha(r.ficha);
    s.dados.auditoria.registrar({
      guildId: i.guildId,
      usuarioId: i.user.id,
      acao: 'ficha.criar',
      alvo: aba,
    });
  } finally {
    CRIANDO.delete(chaveCriacao);
  }
  let aviso = 'Como mestre, use `/vinculo aprovar` para ligar a ficha a um jogador.';
  if (p !== 'mestre') {
    s.dados.vinculos.solicitar(i.guildId, i.user.id, aba);
    aviso =
      'Pedi ao mestre para vincular este personagem a você. Assim que ele aprovar, a ficha é sua.';
  }
  await responder(i, {
    embeds: [
      embed(`🆕 Ficha criada: ${seguro(r.ficha.nome)}`, COR.sucesso)
        .setDescription(`Aba **${seguro(aba)}** criada na planilha.\n\n${aviso}`)
        .addFields(
          { name: 'Espécie', value: seguro(r.ficha.especie), inline: true },
          { name: 'Classe', value: seguro(r.ficha.classe), inline: true },
          { name: 'Aura', value: seguro(r.ficha.aura), inline: true },
          {
            name: 'Atributos',
            value: ATRIBUTOS.map((a) => `${a} ${r.ficha.atributos[a]}`).join(' · '),
          },
        ),
    ],
  });
}

async function historico(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  const informado = i.options.getString('personagem');
  const aba = informado ? await resolverPersonagem(i, s, informado, false) : undefined;
  const registros = s.dados.auditoria.recentes(i.guildId, 15, aba);
  const linhas = registros.map((r) => {
    const quando = `<t:${Math.floor(r.criadoEm / 1000)}:R>`;
    const det = r.detalhes ? ` \`${JSON.stringify(r.detalhes).slice(0, 120)}\`` : '';
    return `${quando} <@${r.usuarioId}> **${r.acao}** ${r.alvo ? seguro(r.alvo) : ''}${det}`;
  });
  await responder(i, {
    privado: true,
    embeds: [
      embed(`📜 Histórico${aba ? ` de ${seguro(aba)}` : ''}`).setDescription(
        linhas.join('\n') || 'Nada registrado ainda.',
      ),
    ],
  });
}

const ESCOLHAS_ATRIBUTO = ATRIBUTOS.map((a) => ({ name: `${a} — ${NOME_ATRIBUTO[a]}`, value: a }));

export const fichaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('ficha')
    .setDescription('Fichas de personagem')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('ver')
        .setDescription('Mostra uma ficha (a sua, se não informar outra)')
        .addStringOption((o) =>
          o.setName('personagem').setDescription('Aba do personagem').setAutocomplete(true),
        )
        .addBooleanOption((o) => o.setName('privado').setDescription('Só você vê')),
    )
    .addSubcommand((sc) =>
      sc
        .setName('editar')
        .setDescription('Altera um campo da ficha (jogador: só campos pessoais)')
        .addStringOption((o) =>
          o
            .setName('campo')
            .setDescription('Campo')
            .setRequired(true)
            .addChoices(...CAMPOS_EDITAVEIS.map((c) => ({ name: NOME_CAMPO[c], value: c }))),
        )
        .addStringOption((o) =>
          o.setName('valor').setDescription('Novo valor').setRequired(true).setMaxLength(500),
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Aba (padrão: seu personagem ativo)')
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('atributo')
        .setDescription('(Mestre) Altera um valor da tabela de atributos')
        .addStringOption((o) =>
          o.setName('personagem').setDescription('Aba').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('atributo')
            .setDescription('Atributo')
            .setRequired(true)
            .addChoices(...ESCOLHAS_ATRIBUTO),
        )
        .addStringOption((o) =>
          o
            .setName('coluna')
            .setDescription('Coluna')
            .setRequired(true)
            .addChoices(
              ...COLUNAS_ATRIBUTO_EDITAVEIS.map((c) => ({ name: NOME_COLUNA[c], value: c })),
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName('valor')
            .setDescription('Novo valor')
            .setRequired(true)
            .setMinValue(-999)
            .setMaxValue(999),
        ),
    )
    .addSubcommand((sc) => {
      sc.setName('criar')
        .setDescription(
          `Cria um personagem novo (${PONTOS_INICIAIS} pontos, até ${MAXIMO_POR_ATRIBUTO} por atributo)`,
        )
        .addStringOption((o) =>
          o.setName('nome').setDescription('Nome completo').setRequired(true).setMaxLength(80),
        )
        .addIntegerOption((o) =>
          o
            .setName('idade')
            .setDescription('Idade')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(100000),
        )
        .addStringOption((o) =>
          o
            .setName('especie')
            .setDescription('Espécie ou Espécie1/Espécie2')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('classe')
            .setDescription('Classe inicial')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('personalidade')
            .setDescription('Personalidade')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('aura').setDescription('Aura').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('historia')
            .setDescription('História em 1 ou 2 frases')
            .setRequired(true)
            .setMinLength(10)
            .setMaxLength(400),
        );
      for (const a of ATRIBUTOS) {
        sc.addIntegerOption((o) =>
          o
            .setName(a.toLowerCase())
            .setDescription(`Pontos em ${NOME_ATRIBUTO[a]}`)
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(MAXIMO_POR_ATRIBUTO),
        );
      }
      return sc
        .addStringOption((o) =>
          o.setName('efeito').setDescription('Efeito inicial (opcional)').setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('aba').setDescription('Nome da aba (padrão: primeiro nome)').setMaxLength(50),
        );
    })
    .addSubcommand((sc) =>
      sc
        .setName('historico')
        .setDescription('(Mestre) Últimas alterações feitas pelo bot')
        .addStringOption((o) =>
          o.setName('personagem').setDescription('Filtrar por aba').setAutocomplete(true),
        ),
    )
    .toJSON(),

  async executar(i, s) {
    const sub = i.options.getSubcommand();
    if (sub === 'ver') return ver(i, s);
    if (sub === 'editar') return editar(i, s);
    if (sub === 'atributo') return atributo(i, s);
    if (sub === 'criar') return criar(i, s);
    if (sub === 'historico') return historico(i, s);
  },

  async autocompletar(i, s) {
    const foco = i.options.getFocused(true).name;
    if (foco === 'personagem')
      return sugerirPersonagens(i, s, i.options.getSubcommand() === 'editar');
    return sugerirCatalogo(i, s);
  },

  botoes: {
    prefixo: PREFIXO_FICHA,
    async executar(i, s) {
      const alvo = lerIdBotaoFicha(i.customId);
      if (!alvo) return;
      const dono = i.message.interactionMetadata?.user.id;
      if (dono && dono !== i.user.id) {
        throw new ErroUsuario('Só quem abriu a ficha pode trocar a página. Use `/ficha ver`.');
      }
      await i.deferUpdate();
      const ficha = await s.fichas(i.guildId).buscarFicha(alvo.aba);
      await i.editReply({
        embeds: [paginaFicha(ficha, alvo.pagina, s.catalogo)],
        components: botoesFicha(ficha.aba, alvo.pagina),
      });
    },
  },
};
