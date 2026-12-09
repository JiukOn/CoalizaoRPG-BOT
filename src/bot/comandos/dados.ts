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
  { name: 'Normal', value: 'normal' },
  { name: 'Vantagem (2d20, fica o maior)', value: 'vantagem' },
  { name: 'Desvantagem (2d20, fica o menor)', value: 'desvantagem' },
];

const escolhasAtributo = (lista: readonly Atributo[]) =>
  lista.map((a) => ({ name: `${a} — ${NOME_ATRIBUTO[a]}`, value: a }));

// ---------------------------------------------------------------------------
// /rolar
// ---------------------------------------------------------------------------

export const rolarCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('rolar')
    .setDescription('Rola dados: d20, 3d6, 2d8+3…')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('dados')
        .setDescription('Expressão, ex.: 1d20+2')
        .setRequired(true)
        .setMaxLength(20),
    )
    .addStringOption((o) =>
      o.setName('motivo').setDescription('Para que é a rolagem').setMaxLength(100),
    )
    .addBooleanOption((o) => o.setName('privado').setDescription('Só você vê o resultado'))
    .toJSON(),

  async executar(i) {
    const texto = i.options.getString('dados', true);
    const expr = lerExpressao(texto);
    if (!expr) {
      throw new ErroUsuario(
        'Expressão inválida. Use algo como `d20`, `3d6` ou `2d8+3` (até 100 dados de até 1000 lados).',
      );
    }
    const r = rolar(expr);
    const motivo = i.options.getString('motivo');
    const valores = r.valores.length > 1 ? cortar(`[${r.valores.join(', ')}]`, 1000) : '';
    const mod = r.modificador ? ` ${sinal(r.modificador)}` : '';
    const e = embed(`🎲 ${r.expressao}`)
      .setDescription(`${valores}${mod}${valores || mod ? ' = ' : ''}**${r.total}**`)
      .setFooter({ text: i.member.displayName });
    if (motivo) e.setAuthor({ name: cortar(motivo, 100) });
    await i.reply({ embeds: [e], ...(i.options.getBoolean('privado') ? EFEMERO : {}) });
  },
};

// ---------------------------------------------------------------------------
// Bônus do personagem ou informado à mão
// ---------------------------------------------------------------------------

interface Rolador {
  nome: string;
  bonus: number;
  /** De onde veio o bônus, para mostrar no resultado. */
  origem: string;
}

/** Usa o bônus informado (ex.: NPC do mestre) ou lê da ficha do personagem ativo. */
async function rolador(i: Interacao, s: Servicos, atributo: Atributo): Promise<Rolador> {
  const manual = i.options.getInteger('bonus');
  if (manual !== null)
    return { nome: i.member.displayName, bonus: manual, origem: 'bônus informado' };
  const v = personagemAtivo(i, s);
  await adiar(i);
  const ficha = await s.fichas(i.guildId).buscarFicha(v.aba);
  return {
    nome: ficha.apelido ?? ficha.nome ?? ficha.aba,
    bonus: ficha.atributos[atributo].bonus,
    origem: `bônus de ${atributo} da ficha`,
  };
}

function linhaRolagem(r: ResultadoTeste, quem: Rolador): string {
  const mod = r.modificador ? ` ${sinal(r.modificador)} (mod.)` : '';
  return `${dadosD20(r.rolagem)} ${sinal(r.bonus)} (${quem.origem})${mod} = **${r.total}** contra **${r.dificuldade}**`;
}

const opcoesTeste = (
  b: SlashCommandBuilder,
  atributos: readonly Atributo[],
  comDificuldade = true,
) => {
  b.setContexts(InteractionContextType.Guild).addStringOption((o) =>
    o
      .setName('atributo')
      .setDescription('Atributo usado')
      .setRequired(true)
      .addChoices(...escolhasAtributo(atributos)),
  );
  if (comDificuldade) {
    b.addIntegerOption((o) =>
      o
        .setName('dificuldade')
        .setDescription('Dificuldade (CD) definida pelo mestre')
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
        .setDescription('Vantagem ou desvantagem')
        .addChoices(...MODOS),
    )
    .addIntegerOption((o) =>
      o
        .setName('modificador')
        .setDescription('Outros bônus/penalidades')
        .setMinValue(-50)
        .setMaxValue(50),
    )
    .addIntegerOption((o) =>
      o
        .setName('bonus')
        .setDescription('Usar este bônus em vez do da sua ficha (NPCs, testes avulsos)')
        .setMinValue(-50)
        .setMaxValue(50),
    );

function lerAtributo(i: Interacao): Atributo {
  const a = i.options.getString('atributo', true);
  if (!(ATRIBUTOS as readonly string[]).includes(a)) throw new ErroUsuario('Atributo inválido.');
  return a as Atributo;
}

const modo = (i: Interacao) => (i.options.getString('modo') ?? 'normal') as Modo;
const modificador = (i: Interacao) => i.options.getInteger('modificador') ?? 0;

// ---------------------------------------------------------------------------
// /teste
// ---------------------------------------------------------------------------

export const testeCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder()
        .setName('teste')
        .setDescription('Teste de atributo contra uma dificuldade'),
      ATRIBUTOS,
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
    const e = embed(
      `${r.sucesso ? '✅' : '❌'} Teste de ${NOME_ATRIBUTO[atributo]} — ${seguro(quem.nome)}`,
      r.sucesso ? COR.sucesso : COR.falha,
    ).setDescription(`${linhaRolagem(r, quem)}\n\n${linhaFaixa(r.faixa)}`);
    await responder(i, { embeds: [e] });
  },
};

// ---------------------------------------------------------------------------
// /investigar
// ---------------------------------------------------------------------------

export const investigarCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder().setName('investigar').setDescription('Teste de investigação'),
      ATRIBUTOS_INVESTIGACAO,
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
      `Dificuldade: **${nivel.nome}** — ${nivel.descricao}`,
      '',
      r.sucesso
        ? '🔎 **Você encontra algo.**'
        : '🔎 **A investigação não revela o que você procura.**',
    ];
    if (r.complicacao) linhas.push(`⚠️ ${COMPLICACOES_INVESTIGACAO[r.complicacao]}`);
    const e = embed(
      `${r.sucesso ? '✅' : '❌'} Investigação (${atributo}) — ${seguro(quem.nome)}`,
      r.sucesso ? (r.complicacao ? COR.aviso : COR.sucesso) : COR.falha,
    ).setDescription(linhas.join('\n'));
    await responder(i, { embeds: [e] });
  },
};

// ---------------------------------------------------------------------------
// /furtividade
// ---------------------------------------------------------------------------

export const furtividadeCmd: Comando = {
  dados: opcoesExtras(
    opcoesTeste(
      new SlashCommandBuilder()
        .setName('furtividade')
        .setDescription('Teste contestado de furtividade contra um observador'),
      ATRIBUTOS_FURTIVIDADE,
      false,
    ).addIntegerOption((o) =>
      o
        .setName('bonus_observador')
        .setDescription('Bônus do observador no atributo de contraparte')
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
      bonusObservador: i.options.getInteger('bonus_observador', true),
      modo: modo(i),
      modificador: modificador(i),
    });
    const contraparte = CONTRAPARTE_FURTIVIDADE[atributo];
    const linhas = [
      `Você: ${dadosD20(r.jogador)} ${sinal(quem.bonus)} = **${r.totalJogador}**`,
      `Observador (${contraparte}): ${dadosD20(r.observador)} ${sinal(r.totalObservador - r.observador.natural)} = **${r.totalObservador}**`,
      '',
      r.sucesso ? '🥷 **Você passa despercebido.**' : '👁️ **Você é notado.**',
    ];
    if (r.falha) linhas.push(`⚠️ ${FALHAS_FURTIVIDADE[r.falha]}`);
    linhas.push('', '-# Em furtividade prolongada, repita o teste a cada 2 turnos.');
    const e = embed(
      `${r.sucesso ? '✅' : '❌'} Furtividade (${atributo}) — ${seguro(quem.nome)}`,
      r.sucesso ? COR.sucesso : COR.falha,
    ).setDescription(linhas.join('\n'));
    await responder(i, { embeds: [e] });
  },
};

export const comandosDados = [rolarCmd, testeCmd, investigarCmd, furtividadeCmd];
