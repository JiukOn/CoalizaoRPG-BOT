import {
  InteractionContextType,
  SlashCommandBuilder,
  type SlashCommandOptionsOnlyBuilder,
} from 'discord.js';
import { ATRIBUTOS, NOME_ATRIBUTO, type Atributo } from '../../core/atributos.ts';
import { lerExpressao, rolar, type Modo } from '../../core/dados.ts';
import {
  ATRIBUTOS_FURTIVIDADE,
  ATRIBUTOS_INVESTIGACAO,
  COMPLICACOES_INVESTIGACAO,
  CONTRAPARTE_FURTIVIDADE,
  DIFICULDADE_MAX,
  DIFICULDADE_MIN,
  FALHAS_FURTIVIDADE,
  NIVEIS_INVESTIGACAO,
  furtividade,
  investigar,
  testeAtributo,
  type AtributoFurtividade,
  type ResultadoTeste,
} from '../../core/testes.ts';
import {
  EFEMERO,
  adiar,
  personagemAtivo,
  responder,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import type { Servicos } from '../servicos.ts';
import { COR, cortar, dadosD20, embed, linhaFaixa, seguro, sinal } from '../visual.ts';

const MODOS: { name: string; value: Modo }[] = [
  { name: 'Normal (um d20)', value: 'normal' },
  { name: 'Vantagem (rola 2d20 e fica com o maior)', value: 'vantagem' },
  { name: 'Desvantagem (rola 2d20 e fica com o menor)', value: 'desvantagem' },
];

const escolhasAtributo = (lista: readonly Atributo[]) =>
  lista.map((a) => ({ name: `${NOME_ATRIBUTO[a]} (${a})`, value: a }));

/* /rolar */

export const rolarCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('rolar')
    .setDescription('Rola qualquer combinação de dados, como d20, 3d6 ou 2d8+3')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('dados')
        .setDescription('O que rolar, como 1d20+2 ou 4d6')
        .setRequired(true)
        .setMaxLength(20),
    )
    .addStringOption((o) =>
      o
        .setName('motivo')
        .setDescription('Para que serve a rolagem (aparece no resultado)')
        .setMaxLength(100),
    )
    .addBooleanOption((o) => o.setName('privado').setDescription('Mostra o resultado só para você'))
    .toJSON(),

  async executar(i) {
    const texto = i.options.getString('dados', true);
    const expr = lerExpressao(texto);
    if (!expr) {
      throw new ErroUsuario(
        'Não entendi essa rolagem. Escreva a quantidade de dados, a letra d e o número de lados, como `d20`, `3d6` ou `2d8+3`. O limite é de 100 dados com até 1000 lados cada.',
      );
    }
    const r = rolar(expr);
    const motivo = i.options.getString('motivo');
    const mostraDados = r.valores.length > 1 || r.modificador !== 0;
    const valores = mostraDados ? cortar(`[${r.valores.join(', ')}]`, 1000) : '';
    const mod = r.modificador ? ` ${sinal(r.modificador)}` : '';
    const e = embed(`🎲 Rolagem de ${r.expressao}`)
      .setDescription(`${valores}${mod}${mostraDados ? ' = ' : ''}**${r.total}**`)
      .setFooter({ text: `Rolado por ${i.member.displayName}` });
    if (motivo) e.setAuthor({ name: cortar(motivo, 100) });
    await i.reply({ embeds: [e], ...(i.options.getBoolean('privado') ? EFEMERO : {}) });
  },
};

/* Bônus do personagem ou informado à mão */

interface Rolador {
  nome: string;
  bonus: number;
  /** De onde veio o bônus, para mostrar no resultado. */
  origem: string;
}

/** Usa o bônus informado (NPC do mestre, por exemplo) ou lê da ficha do personagem ativo. */
async function rolador(i: Interacao, s: Servicos, atributo: Atributo): Promise<Rolador> {
  const manual = i.options.getInteger('bônus');
  if (manual !== null)
    return { nome: i.member.displayName, bonus: manual, origem: 'bônus informado' };
  const v = personagemAtivo(i, s);
  await adiar(i);
  const ficha = await s.fichas(i.guildId).buscarFicha(v.aba);
  return {
    nome: ficha.apelido ?? ficha.nome ?? ficha.aba,
    bonus: ficha.atributos[atributo].bonus,
    origem: `bônus de ${NOME_ATRIBUTO[atributo]}`,
  };
}

function linhaRolagem(r: ResultadoTeste, quem: Rolador): string {
  const mod = r.modificador ? ` ${sinal(r.modificador)} (modificador)` : '';
  return `${dadosD20(r.rolagem)} ${sinal(r.bonus)} (${quem.origem})${mod} = **${r.total}** contra dificuldade **${r.dificuldade}**`;
}

/** Explica quando o dado natural decide sozinho, mesmo contra o total. */
function notaNatural(r: ResultadoTeste): string | null {
  if (r.faixa.classe === 'critico')
    return 'O 20 natural garante o sucesso, seja qual for a dificuldade.';
  if (r.faixa.classe === 'desastre')
    return 'O 1 natural é sempre uma falha, seja qual for o total.';
  return null;
}

const opcoesTeste = (
  b: SlashCommandBuilder,
  atributos: readonly Atributo[],
  descricaoAtributo: string,
  descricaoDificuldade: string | null,
) => {
  b.setContexts(InteractionContextType.Guild).addStringOption((o) =>
    o
      .setName('atributo')
      .setDescription(descricaoAtributo)
      .setRequired(true)
      .addChoices(...escolhasAtributo(atributos)),
  );
  if (descricaoDificuldade) {
    b.addIntegerOption((o) =>
      o
        .setName('dificuldade')
        .setDescription(descricaoDificuldade)
        .setRequired(true)
        .setMinValue(DIFICULDADE_MIN)
        .setMaxValue(DIFICULDADE_MAX),
    );
  }
  return b;
};

const opcoesExtras = (b: SlashCommandOptionsOnlyBuilder) =>
  b
    .addStringOption((o) =>
      o
        .setName('modo')
        .setDescription('Rola com vantagem ou desvantagem')
        .addChoices(...MODOS),
    )
    .addIntegerOption((o) =>
      o
        .setName('modificador')
        .setDescription('Bônus ou penalidade extra, de habilidades, itens ou condições')
        .setMinValue(-50)
        .setMaxValue(50),
    )
    .addIntegerOption((o) =>
      o
        .setName('bônus')
        .setDescription('Usa este bônus no lugar do da ficha (para NPCs ou testes avulsos)')
        .setMinValue(-50)
        .setMaxValue(50),
    );

function lerAtributo(i: Interacao): Atributo {
  const a = i.options.getString('atributo', true);
  if (!(ATRIBUTOS as readonly string[]).includes(a)) {
    throw new ErroUsuario('Esse atributo não existe. Escolha um da lista.');
  }
  return a as Atributo;
}

const modo = (i: Interacao) => (i.options.getString('modo') ?? 'normal') as Modo;
const modificador = (i: Interacao) => i.options.getInteger('modificador') ?? 0;

/* /teste */

export const testeCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder()
        .setName('teste')
        .setDescription(
          'Testa um atributo do seu personagem contra a dificuldade dada pelo mestre',
        ),
      ATRIBUTOS,
      'Atributo que a ação exige',
      'Número que o resultado precisa igualar ou superar',
    ),
  ).toJSON(),

  async executar(i, s) {
    const atributo = lerAtributo(i);
    const quem = await rolador(i, s, atributo);
    const r = testeAtributo({
      bonus: quem.bonus,
      dificuldade: i.options.getInteger('dificuldade', true),
      modo: modo(i),
      modificador: modificador(i),
    });
    const linhas = [linhaRolagem(r, quem), '', linhaFaixa(r.faixa)];
    const nota = notaNatural(r);
    if (nota) linhas.push(nota);
    const e = embed(
      `${r.sucesso ? '✅ Sucesso' : '❌ Falha'} em ${NOME_ATRIBUTO[atributo]} · ${seguro(quem.nome)}`,
      r.sucesso ? COR.sucesso : COR.falha,
    ).setDescription(linhas.join('\n'));
    await responder(i, { embeds: [e] });
  },
};

/* /investigar */

export const investigarCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder()
        .setName('investigar')
        .setDescription('Procura pistas e segredos num teste de investigação'),
      ATRIBUTOS_INVESTIGACAO,
      'Atributo usado na busca',
      'Dificuldade: 8 fácil, 12 comum, 16 complexa, 18 ou mais oculta',
    ),
  ).toJSON(),

  async executar(i, s) {
    const atributo = lerAtributo(i);
    const quem = await rolador(i, s, atributo);
    const r = investigar({
      bonus: quem.bonus,
      dificuldade: i.options.getInteger('dificuldade', true),
      modo: modo(i),
      modificador: modificador(i),
    });
    const nivel = NIVEIS_INVESTIGACAO[r.nivel];
    const linhas = [
      linhaRolagem(r, quem),
      `Pista **${nivel.nome}**: ${nivel.descricao}`,
      '',
      r.sucesso ? '🔎 **Você encontra algo.**' : '🔎 **A busca não revela o que você procura.**',
    ];
    if (r.complicacao) {
      linhas.push(`⚠️ **Complicação:** ${COMPLICACOES_INVESTIGACAO[r.complicacao]}`);
    }
    const nota = notaNatural(r);
    if (nota) linhas.push(nota);
    const e = embed(
      `${r.sucesso ? '✅' : '❌'} Investigação com ${NOME_ATRIBUTO[atributo]} · ${seguro(quem.nome)}`,
      r.sucesso ? (r.complicacao ? COR.aviso : COR.sucesso) : COR.falha,
    ).setDescription(linhas.join('\n'));
    await responder(i, { embeds: [e] });
  },
};

/* /furtividade */

export const furtividadeCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder()
        .setName('furtividade')
        .setDescription('Tenta passar sem ser notado, num teste contra quem observa'),
      ATRIBUTOS_FURTIVIDADE,
      'Atributo usado para não ser notado',
      null,
    ).addIntegerOption((o) =>
      o
        .setName('observador')
        .setDescription('Bônus de quem observa no atributo que se opõe ao seu')
        .setRequired(true)
        .setMinValue(-50)
        .setMaxValue(50),
    ),
  ).toJSON(),

  async executar(i, s) {
    const atributo = lerAtributo(i) as AtributoFurtividade;
    const quem = await rolador(i, s, atributo);
    const r = furtividade({
      bonus: quem.bonus,
      bonusObservador: i.options.getInteger('observador', true),
      modo: modo(i),
      modificador: modificador(i),
    });
    const contraparte = CONTRAPARTE_FURTIVIDADE[atributo];
    const mod = modificador(i);
    const linhas = [
      `**Você:** ${dadosD20(r.jogador)} ${sinal(quem.bonus)}${mod ? ` ${sinal(mod)}` : ''} = **${r.totalJogador}**`,
      `**Observador** (${NOME_ATRIBUTO[contraparte]}): ${dadosD20(r.observador)} ${sinal(r.totalObservador - r.observador.natural)} = **${r.totalObservador}**`,
      '',
      r.sucesso ? '🥷 **Você passa sem ser notado.**' : '👁️ **Você foi notado.**',
    ];
    if (r.falha) linhas.push(`⚠️ ${FALHAS_FURTIVIDADE[r.falha]}`);
    const e = embed(
      `${r.sucesso ? '✅' : '❌'} Furtividade com ${NOME_ATRIBUTO[atributo]} · ${seguro(quem.nome)}`,
      r.sucesso ? COR.sucesso : COR.falha,
    )
      .setDescription(linhas.join('\n'))
      .setFooter({
        text: 'Você precisa superar quem observa; empate favorece o observador. Em furtividade longa, repita o teste a cada 2 turnos.',
      });
    await responder(i, { embeds: [e] });
  },
};

export const comandosDados = [rolarCmd, testeCmd, investigarCmd, furtividadeCmd];
