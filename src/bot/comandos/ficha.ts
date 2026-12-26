import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { ATRIBUTOS, ehAtributo, NOME_ATRIBUTO, type Atributo } from '../../core/atributos.ts';
import { MAXIMO_POR_ATRIBUTO, PONTOS_INICIAIS, validarCriacao } from '../../core/criacao.ts';
import {
  CAMPOS_PRINCIPAL,
  COLUNAS_ATRIBUTO_EDITAVEIS,
  type CampoPrincipal,
  type ColunaAtributoEditavel,
} from '../../sheets/layout.ts';
import {
  adiar,
  aguardar,
  exigirJogador,
  exigirAcessoFicha,
  exigirMestre,
  filtrarNomes,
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
import { pedirPersonagem } from '../pedidos.ts';
import type { Servicos } from '../servicos.ts';
import { COR, cortar, embed, LIMITE, seguro } from '../visual.ts';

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
  historia1: 'História, primeira linha',
  historia2: 'História, segunda linha',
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
  mais: 'Valor a somar',
  menos: 'Valor a subtrair',
};

/** Sugestões de personagem: todas as abas para o mestre; para jogadores, só as próprias. */
export async function sugerirPersonagens(i: Autocompletar, s: Servicos): Promise<void> {
  const termo = i.options.getFocused();
  const meus = s.dados.vinculos.personagens(i.guildId, i.user.id).map((v) => v.aba);
  if (papel(i, s) !== 'mestre') {
    await responderOpcoes(i, filtrarNomes(meus, termo));
    return;
  }
  const todas = await s.fichas(i.guildId).listarPersonagens();
  await responderOpcoes(i, filtrarNomes([...meus, ...todas], termo));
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
  return responderOpcoes(i, nomes[foco.name === 'espécie' ? 'especie' : foco.name]?.() ?? []);
}

async function ver(i: Interacao, s: Servicos): Promise<void> {
  exigirJogador(i, s);
  const privado = i.options.getBoolean('privado') ?? true;
  const busca = resolverPersonagem(i, s, i.options.getString('personagem')).then((aba) =>
    s.fichas(i.guildId).buscarFicha(aba),
  );
  const ficha = await aguardar(i, busca, privado);
  await responder(i, {
    privado,
    embeds: [paginaFicha(ficha, 'resumo', s.catalogo)],
    components: botoesFicha(ficha.aba, 'resumo', ficha.extras.length > 0),
  });
}

async function editar(i: Interacao, s: Servicos): Promise<void> {
  const p = exigirJogador(i, s);
  const campo = i.options.getString('campo', true) as CampoPrincipal;
  if (!CAMPOS_EDITAVEIS.includes(campo)) {
    throw new ErroUsuario('Esse campo não existe na ficha. Escolha um da lista.');
  }
  await adiar(i, true);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem'));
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
  const anterior = antes ? comoTexto(valorAtual(antes, campo)) : '';
  const e = embed('✏️ Ficha atualizada', COR.sucesso).setDescription(
    `O campo **${NOME_CAMPO[campo]}** de **${seguro(aba)}** foi atualizado.`,
  );
  if (anterior !== '') {
    e.addFields({ name: 'Antes', value: cortar(seguro(anterior), LIMITE.campo) });
  }
  e.addFields({ name: 'Agora', value: cortar(seguro(String(valor)), LIMITE.campo) });
  await responder(i, { embeds: [e] });
}

/** Texto de um valor simples (texto, número, sim/não); qualquer outra coisa vira vazio. */
function comoTexto(v: unknown): string {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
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
      return f.xp ? `${f.xp.atual}${f.xp.proximo === null ? '' : `/${f.xp.proximo}`}` : null;
    default:
      return f[campo];
  }
}

async function atributo(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  await adiar(i, true);
  const aba = await resolverPersonagem(i, s, i.options.getString('personagem', true));
  const atr = i.options.getString('atributo', true) as Atributo;
  const coluna = i.options.getString('coluna', true) as ColunaAtributoEditavel;
  const valor = i.options.getInteger('valor', true);
  if (!ATRIBUTOS.includes(atr) || !COLUNAS_ATRIBUTO_EDITAVEIS.includes(coluna)) {
    throw new ErroUsuario('Esse atributo ou essa coluna não existe. Escolha um da lista.');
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
        `A coluna **${NOME_COLUNA[coluna]}** de **${NOME_ATRIBUTO[atr]}** (${atr}) em **${seguro(aba)}** agora vale **${valor}**.\nO valor final e o bônus são recalculados pela planilha.`,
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
  if (o.criandoAgora) return 'Sua ficha anterior ainda está sendo criada. Espere alguns segundos.';
  if (o.temPedidoPendente) {
    return 'Você já tem um pedido de personagem esperando o mestre. Assim que ele responder, você pode criar outro.';
  }
  if (o.criadasNaJanela >= CRIACOES_POR_DIA) {
    return `Você já criou ${CRIACOES_POR_DIA} fichas nas últimas 24 horas. Tente de novo amanhã ou fale com o mestre.`;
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
      especie: i.options.getString('espécie', true),
      classe: i.options.getString('classe', true),
      personalidade: i.options.getString('personalidade', true),
      aura: i.options.getString('aura', true),
      efeito: i.options.getString('efeito') ?? undefined,
      historia: i.options.getString('história', true),
      atributos,
      aba: i.options.getString('aba') ?? undefined,
    },
    s.catalogo,
  );
  if (!r.ok) {
    await responder(i, {
      privado: true,
      embeds: [
        embed('A ficha não foi criada', COR.falha).setDescription(
          `Corrija estes pontos e tente de novo:\n${r.erros.map((e) => `• ${e}`).join('\n')}`,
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
  let aviso =
    'Para entregar a ficha a um jogador, gere um código com `/vinculo codigo` ou ligue direto com `/vinculo aprovar`.';
  if (p !== 'mestre') {
    const avisado = await pedirPersonagem(i, s, aba);
    aviso = `O pedido para ligar esta ficha à sua conta foi registrado${avisado ? ' e o mestre recebeu um aviso' : ''}. Quando ele aprovar, o personagem aparece em \`/personagem meus\`.`;
  }
  await responder(i, {
    embeds: [
      embed(`🆕 Nova ficha: ${seguro(r.ficha.nome)}`, COR.sucesso)
        .setDescription(`A aba **${seguro(aba)}** foi criada na planilha.\n\n${aviso}`)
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

/** Uma linha legível do histórico: quem fez o quê, em qual ficha. */
interface MudancaRegistrada {
  nome: string;
  de: unknown;
  para: unknown;
}

export function descreverRegistro(r: {
  acao: string;
  alvo: string | null;
  detalhes: Record<string, unknown> | null;
}): string {
  const d = r.detalhes ?? {};
  const alvo = r.alvo ? `**${seguro(r.alvo)}**` : '';
  const texto = (v: unknown) => cortar(seguro(comoTexto(v)), 80);
  const jogador = typeof d.jogador === 'string' ? `<@${d.jogador}>` : 'um jogador';
  switch (r.acao) {
    case 'ficha.editar': {
      const campo =
        (NOME_CAMPO as Partial<Record<string, string>>)[comoTexto(d.campo)] ?? 'um campo';
      return `mudou ${campo} de ${alvo} para "${texto(d.para)}"`;
    }
    case 'ficha.atributo': {
      const nomeAtr = comoTexto(d.atributo);
      const atr = ehAtributo(nomeAtr) ? NOME_ATRIBUTO[nomeAtr] : 'um atributo';
      const col =
        (NOME_COLUNA as Partial<Record<string, string>>)[comoTexto(d.coluna)] ?? 'uma coluna';
      return `mudou ${col} de ${atr} em ${alvo} para ${texto(d.para)}`;
    }
    case 'vtt.ficha': {
      const mudancas = Array.isArray(d.mudancas) ? (d.mudancas as MudancaRegistrada[]) : [];
      const lista = mudancas.map(
        (m) => `${seguro(m.nome)} de "${texto(m.de)}" para "${texto(m.para)}"`,
      );
      return `recebeu do VTT em ${alvo}: ${cortar(lista.join('; '), 600)}`;
    }
    case 'vtt.ficha.ligar':
      return `ligou ${alvo} ao herói ${texto(d.heroi)} do VTT`;
    case 'vtt.ficha.desligar':
      return `desligou ${alvo} do VTT`;
    case 'ficha.criar':
      return `criou a ficha ${alvo}`;
    case 'vinculo.entrar':
      return `entrou com ${alvo}${typeof d.substituido === 'string' ? ` no lugar de <@${d.substituido}>` : ''}`;
    case 'vinculo.sair':
      return `saiu de ${alvo}`;
    case 'vinculo.senha':
      return `trocou a senha de ${alvo}`;
    case 'vinculo.codigo':
      return `gerou um código de acesso para ${alvo}`;
    case 'vinculo.codigo.revogar':
      return `apagou o código de acesso de ${alvo}`;
    case 'vinculo.travado':
      return `errou o código de ${alvo} vezes demais e travou o acesso`;
    case 'vinculo.aprovar':
      return `ligou ${jogador} a ${alvo}`;
    case 'vinculo.remover':
      return `desligou ${jogador} de ${alvo}`;
    case 'mestre.teste':
      return `pediu um teste de ${ehAtributo(comoTexto(d.atributo)) ? NOME_ATRIBUTO[comoTexto(d.atributo) as Atributo] : 'atributo'}`;
    case 'mestre.habilidade':
      return `${d.remover === true ? 'tirou' : 'deu'} a habilidade ${texto(d.habilidade)} ${d.remover === true ? 'de' : 'a'} ${alvo}`;
    case 'mestre.recompensa': {
      const ganhos = [
        ...(d.xp ? [`${texto(d.xp)} de XP`] : []),
        ...(d.dinheiro ? [`${texto(d.dinheiro)} de dinheiro`] : []),
      ];
      return `lançou ${ganhos.join(' e ')} em ${alvo}`;
    }
    case 'inventario.adicionar':
      return `deu ${texto(d.item)} ×${texto(d.quantidade)} a ${alvo}`;
    case 'inventario.usar':
      return `usou ${texto(d.item)} ×${texto(d.quantidade)} de ${alvo}`;
    case 'inventario.equipar':
      return `equipou ${texto(d.item)} em ${alvo}`;
    case 'inventario.guardar':
      return `guardou ${texto(d.item)} de ${alvo}`;
    case 'mestre.assumir':
      return `passou a jogar como ${alvo}`;
    case 'mestre.soltar':
      return `deixou de jogar como ${alvo}`;
    default:
      return r.acao.startsWith('config.')
        ? 'mudou a configuração do servidor'
        : `fez uma alteração em ${alvo}`;
  }
}

async function historico(i: Interacao, s: Servicos): Promise<void> {
  exigirMestre(i, s);
  await adiar(i, true);
  const informado = i.options.getString('personagem');
  const aba = informado ? await resolverPersonagem(i, s, informado) : undefined;
  const registros = s.dados.auditoria.recentes(i.guildId, 15, aba);
  const linhas = registros.map(
    (r) => `<t:${Math.floor(r.criadoEm / 1000)}:R> <@${r.usuarioId}> ${descreverRegistro(r)}`,
  );
  await responder(i, {
    embeds: [
      embed(`📜 Histórico${aba ? ` de ${seguro(aba)}` : ''}`)
        .setDescription(
          cortar(linhas.join('\n'), LIMITE.descricao) || 'Nenhuma mudança registrada ainda.',
        )
        .setFooter({ text: 'As 15 mudanças mais recentes feitas pelo bot.' }),
    ],
  });
}

const ESCOLHAS_ATRIBUTO = ATRIBUTOS.map((a) => ({ name: `${NOME_ATRIBUTO[a]} (${a})`, value: a }));

export const fichaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('ficha')
    .setDescription('Vê, edita e cria fichas de personagem')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('ver')
        .setDescription('Mostra a sua ficha; o mestre pode abrir a de qualquer personagem')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome da ficha (a aba na planilha)')
            .setAutocomplete(true),
        )
        .addBooleanOption((o) =>
          o.setName('privado').setDescription('Mostra a ficha só para você (padrão: sim)'),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('editar')
        .setDescription('Muda um campo da ficha; jogadores editam só os campos pessoais')
        .addStringOption((o) =>
          o
            .setName('campo')
            .setDescription('O que mudar')
            .setRequired(true)
            .addChoices(...CAMPOS_EDITAVEIS.map((c) => ({ name: NOME_CAMPO[c], value: c }))),
        )
        .addStringOption((o) =>
          o
            .setName('valor')
            .setDescription('Novo conteúdo do campo')
            .setRequired(true)
            .setMaxLength(500),
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha a editar (se vazio, a do seu personagem ativo)')
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('atributo')
        .setDescription('Só o mestre: muda um número da tabela de atributos')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Ficha a mudar')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('atributo')
            .setDescription('Atributo a mudar')
            .setRequired(true)
            .addChoices(...ESCOLHAS_ATRIBUTO),
        )
        .addStringOption((o) =>
          o
            .setName('coluna')
            .setDescription('Coluna da tabela')
            .setRequired(true)
            .addChoices(
              ...COLUNAS_ATRIBUTO_EDITAVEIS.map((c) => ({ name: NOME_COLUNA[c], value: c })),
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName('valor')
            .setDescription('Novo número para a coluna')
            .setRequired(true)
            .setMinValue(-999)
            .setMaxValue(999),
        ),
    )
    .addSubcommand((sc) => {
      sc.setName('criar')
        .setDescription(
          `Cria um personagem novo com ${PONTOS_INICIAIS} pontos de atributo (no máximo ${MAXIMO_POR_ATRIBUTO} em cada)`,
        )
        .addStringOption((o) =>
          o
            .setName('nome')
            .setDescription('Nome completo do personagem')
            .setRequired(true)
            .setMaxLength(80),
        )
        .addIntegerOption((o) =>
          o
            .setName('idade')
            .setDescription('Idade em anos')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(100000),
        )
        .addStringOption((o) =>
          o
            .setName('espécie')
            .setDescription('Espécie inicial; para um híbrido, junte duas com barra')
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
            .setDescription('Personalidade do personagem')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('aura')
            .setDescription('Aura do personagem')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('história')
            .setDescription('A história do personagem em uma ou duas frases')
            .setRequired(true)
            .setMinLength(10)
            .setMaxLength(400),
        );
      for (const a of ATRIBUTOS) {
        sc.addIntegerOption((o) =>
          o
            .setName(a.toLowerCase())
            .setDescription(`Pontos em ${NOME_ATRIBUTO[a]} (0 a ${MAXIMO_POR_ATRIBUTO})`)
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(MAXIMO_POR_ATRIBUTO),
        );
      }
      return sc
        .addStringOption((o) =>
          o
            .setName('efeito')
            .setDescription('Efeito inicial, se o personagem tiver um')
            .setAutocomplete(true),
        )
        .addStringOption((o) =>
          o
            .setName('aba')
            .setDescription('Nome da aba na planilha (se vazio, usa o primeiro nome)')
            .setMaxLength(50),
        );
    })
    .addSubcommand((sc) =>
      sc
        .setName('historico')
        .setDescription('Só o mestre: mostra as últimas mudanças feitas pelo bot')
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Mostra só as mudanças desta ficha')
            .setAutocomplete(true),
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
    if (foco === 'personagem') return sugerirPersonagens(i, s);
    return sugerirCatalogo(i, s);
  },

  botoes: {
    prefixo: PREFIXO_FICHA,
    async executar(i, s) {
      const alvo = lerIdBotaoFicha(i.customId);
      if (!alvo) return;
      exigirJogador(i, s);
      const dono = i.message.interactionMetadata?.user.id;
      if (dono && dono !== i.user.id) {
        throw new ErroUsuario(
          'Só quem abriu esta ficha pode trocar de página. Para ver por conta própria, use `/ficha ver`.',
        );
      }
      exigirAcessoFicha(i, s, alvo.aba);
      const ficha = await aguardar(i, s.fichas(i.guildId).buscarFicha(alvo.aba));
      const pagina = {
        embeds: [paginaFicha(ficha, alvo.pagina, s.catalogo)],
        components: botoesFicha(ficha.aba, alvo.pagina, ficha.extras.length > 0),
      };
      if (i.deferred) await i.editReply(pagina);
      else await i.update(pagina);
    },
  },
};
