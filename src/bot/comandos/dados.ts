import {
  InteractionContextType,
  SlashCommandBuilder,
  type SlashCommandOptionsOnlyBuilder,
} from 'discord.js';
import { ATRIBUTOS, NOME_ATRIBUTO, type Atributo } from '../../core/atributos.ts';
import { lerSoma, rolarSoma, type Modo } from '../../core/dados.ts';
import {
  ATRIBUTOS_FURTIVIDADE,
  ATRIBUTOS_INVESTIGACAO,
  COMPLICACOES_INVESTIGACAO,
  CONTRAPARTE_FURTIVIDADE,
  DIFICULDADE_MAX,
  DIFICULDADE_MIN,
  FALHAS_FURTIVIDADE,
  NIVEIS_INVESTIGACAO,
  TIPOS_ATAQUE,
  atacar,
  descansar,
  furtividade,
  furtividadeContraDificuldade,
  investigar,
  testeAtributo,
  type AtributoFurtividade,
  type ResultadoTeste,
  type TipoAtaque,
} from '../../core/testes.ts';
import {
  EFEMERO,
  aguardar,
  exigirJogador,
  personagemAtivo,
  personagemEmUso,
  type Comando,
  type Interacao,
} from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import { responderRolagem } from '../rolagemNaMesa.ts';
import type { Servicos } from '../servicos.ts';
import { combateDoCanal, combatenteOuErro, mesaDoCombate, sugerirCombatentes } from '../combate.ts';
import { defesaNaMesa } from '../iniciativaDaMesa.ts';
import { COR, cortar, dadosD20, embed, linhaFaixa, seguro, sinal } from '../visual.ts';

export const MODOS: { name: string; value: Modo }[] = [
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
    .setDescription('Rola qualquer combinação de dados, como d20, 3d6 ou 1d8+1d4+2')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('dados')
        .setDescription('O que rolar, como 1d20+2 ou 1d8+1d4+2')
        .setRequired(true)
        .setMaxLength(60),
    )
    .addStringOption((o) =>
      o
        .setName('motivo')
        .setDescription('Para que serve a rolagem (aparece no resultado)')
        .setMaxLength(100),
    )
    .addBooleanOption((o) => o.setName('privado').setDescription('Mostra o resultado só para você'))
    .toJSON(),

  async executar(i, s) {
    const texto = i.options.getString('dados', true);
    const expr = lerSoma(texto);
    if (!expr) {
      throw new ErroUsuario(
        'Não entendi essa rolagem. Escreva a quantidade de dados, a letra d e o número de lados, como `d20`, `2d8+3` ou `1d8+1d4+2`. O limite é de 100 dados com até 1000 lados cada.',
      );
    }
    const r = rolarSoma(expr);
    const motivo = i.options.getString('motivo');
    const dados = r.grupos.reduce((n, g) => n + g.valores.length, 0);
    const mostraDados = dados > 1 || r.modificador !== 0 || r.total < 0;
    const listas = r.grupos.map(
      (g, n) => `${g.sinal < 0 ? '−' : n ? '+' : ''}[${g.valores.join(', ')}]`,
    );
    const valores = mostraDados ? cortar(listas.join(' '), 1000) : '';
    const mod = r.modificador ? ` ${sinal(r.modificador)}` : '';
    const e = embed(`🎲 Rolagem de ${r.expressao}`)
      .setDescription(`${valores}${mod}${mostraDados ? ' = ' : ''}**${r.total}**`)
      .setFooter({ text: `Rolado por ${i.member.displayName}` });
    if (motivo) e.setAuthor({ name: cortar(motivo, 100) });
    if (i.options.getBoolean('privado')) await i.reply({ embeds: [e], ...EFEMERO });
    else await responderRolagem(i, s, e);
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
  const ficha = await aguardar(i, s.fichas(i.guildId).buscarFicha(v.aba));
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
    await responderRolagem(i, s, e);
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
    await responderRolagem(i, s, e);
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
    )
      .addIntegerOption((o) =>
        o
          .setName('observador')
          .setDescription('Bônus de quem observa no atributo que se opõe ao seu')
          .setMinValue(-50)
          .setMaxValue(50),
      )
      .addIntegerOption((o) =>
        o
          .setName('dificuldade')
          .setDescription('Sem observador direto: a dificuldade que o mestre deu')
          .setMinValue(DIFICULDADE_MIN)
          .setMaxValue(DIFICULDADE_MAX),
      ),
  ).toJSON(),

  async executar(i, s) {
    const atributo = lerAtributo(i) as AtributoFurtividade;
    const observador = i.options.getInteger('observador');
    const dificuldade = i.options.getInteger('dificuldade');
    if ((observador === null) === (dificuldade === null)) {
      throw new ErroUsuario(
        'Preencha só um dos dois: `observador`, com o bônus de quem pode ver você, ou `dificuldade`, com o número que o mestre deu.',
      );
    }
    const quem = await rolador(i, s, atributo);
    if (dificuldade !== null) {
      const t = furtividadeContraDificuldade({
        bonus: quem.bonus,
        dificuldade,
        modo: modo(i),
        modificador: modificador(i),
      });
      const texto = [
        linhaRolagem(t, quem),
        '',
        t.sucesso ? '🥷 **Você passa sem ser notado.**' : '👁️ **Você não conseguiu se esconder.**',
      ];
      if (t.falha) texto.push(`⚠️ ${FALHAS_FURTIVIDADE[t.falha]}`);
      const nota = notaNatural(t);
      if (nota) texto.push(nota);
      await responderRolagem(
        i,
        s,
        embed(
          `${t.sucesso ? '✅' : '❌'} Furtividade com ${NOME_ATRIBUTO[atributo]} · ${seguro(quem.nome)}`,
          t.sucesso ? COR.sucesso : COR.falha,
        )
          .setDescription(texto.join('\n'))
          .setFooter({ text: 'Em furtividade longa, repita o teste a cada 2 turnos.' }),
      );
      return;
    }
    const r = furtividade({
      bonus: quem.bonus,
      bonusObservador: observador ?? 0,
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
    await responderRolagem(i, s, e);
  },
};

/* /atacar */

export const atacarCmd: Comando = {
  dados: opcoesExtras(
    new SlashCommandBuilder()
      .setName('atacar')
      .setDescription('Ataca um alvo: os dois rolam 1d20 e o maior total vence')
      .setContexts(InteractionContextType.Guild)
      .addStringOption((o) =>
        o
          .setName('tipo')
          .setDescription('Como é o ataque')
          .setRequired(true)
          .addChoices(
            ...Object.entries(TIPOS_ATAQUE).map(([value, t]) => ({
              name: `${t.nome} (${t.ataque} contra ${t.defesa})`,
              value,
            })),
          ),
      )
      .addIntegerOption((o) =>
        o
          .setName('alvo')
          .setDescription('Bônus do alvo em FRC (físico), RES (energético) ou DEX (esquiva)')
          .setMinValue(-50)
          .setMaxValue(50),
      )
      .addStringOption((o) =>
        o
          .setName('combatente')
          .setDescription('Alvo que está na iniciativa; o bot usa o bônus dele sem mostrar')
          .setAutocomplete(true),
      )
      .addBooleanOption((o) =>
        o
          .setName('esquiva')
          .setDescription('O alvo tenta esquivar com Destreza em vez de defender'),
      ),
  ).toJSON(),

  async executar(i, s) {
    const tipo = TIPOS_ATAQUE[i.options.getString('tipo', true) as TipoAtaque];
    const esquiva = i.options.getBoolean('esquiva') ?? false;
    const defesa: Atributo = esquiva ? 'DEX' : tipo.defesa;
    const informado = i.options.getInteger('alvo');
    const nomeAlvo = i.options.getString('combatente');
    if ((informado === null) === (nomeAlvo === null)) {
      throw new ErroUsuario(
        'Preencha só um: `combatente`, para um alvo que está na iniciativa, ou `alvo`, com o bônus dele.',
      );
    }
    let bonusAlvo = informado ?? 0;
    let alvo = 'Alvo';
    if (nomeAlvo !== null) {
      const mesa = mesaDoCombate(i, s);
      const achado = mesa
        ? { nome: nomeAlvo, defesas: { [defesa]: await defesaNaMesa(i, mesa, nomeAlvo, defesa) } }
        : combatenteOuErro(combateDoCanal(i, s), nomeAlvo);
      const bonus = achado.defesas?.[defesa];
      if (bonus === undefined) {
        throw new ErroUsuario(
          `O bônus de ${NOME_ATRIBUTO[defesa]} de ${achado.nome} não está na iniciativa. Peça o número ao mestre e use o campo \`alvo\`.`,
        );
      }
      bonusAlvo = bonus;
      alvo = seguro(achado.nome);
    }
    const quem = await rolador(i, s, tipo.ataque);
    const mod = modificador(i);
    const r = atacar({
      bonus: quem.bonus,
      bonusAlvo,
      modo: modo(i),
      modificador: mod,
    });
    const errou = esquiva ? '💨 **O alvo esquivou.**' : '🛡️ **O alvo resistiu ao ataque.**';
    const linhas = [
      `**Você** (${NOME_ATRIBUTO[tipo.ataque]}): ${dadosD20(r.atacante)} ${sinal(quem.bonus)}${mod ? ` ${sinal(mod)}` : ''} = **${r.totalAtacante}**`,
      nomeAlvo === null
        ? `**Alvo** (${NOME_ATRIBUTO[defesa]}): ${dadosD20(r.alvo)} ${sinal(bonusAlvo)} = **${r.totalAlvo}**`
        : `**${alvo}** (${NOME_ATRIBUTO[defesa]}): **${r.totalAlvo}**`,
      '',
      r.acertou ? '⚔️ **O ataque acertou.**' : errou,
      linhaFaixa(r.faixa),
    ];
    if (r.faixa.classe === 'critico')
      linhas.push('Se o golpe pegou numa vestimenta ou escudo, o item pode perder 1d4 de DP.');
    if (r.faixa.classe === 'desastre')
      linhas.push('O item usado no ataque se desgasta: role 1d4 e tire da durabilidade dele.');
    const e = embed(
      `${r.acertou ? '✅' : '❌'} ${tipo.nome} · ${seguro(quem.nome)}`,
      r.acertou ? COR.sucesso : COR.falha,
    ).setDescription(linhas.join('\n'));
    if (r.acertou) {
      e.setFooter({
        text:
          nomeAlvo === null
            ? `Agora role o dano da arma ou habilidade com /rolar. O alvo reduz até o bônus dele de ${NOME_ATRIBUTO[tipo.defesa]}.`
            : 'Agora role o dano da arma ou habilidade com /rolar. O mestre anota com /iniciativa dano.',
      });
    }
    await responderRolagem(i, s, e);
  },

  autocompletar: sugerirCombatentes,
};

export const descansarCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('descansar')
    .setDescription('Rola 1d20 para o descanso e diz o que o personagem recupera')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('modo')
        .setDescription('Vantagem ou desvantagem, como a de um item com Conforto')
        .addChoices(...MODOS),
    )
    .toJSON(),

  async executar(i, s) {
    exigirJogador(i, s);
    const r = descansar(modo(i));
    const cor = { desastre: COR.falha, ruim: COR.aviso, normal: COR.neutro };
    await responderRolagem(
      i,
      s,
      embed(
        `🛌 Descanso de ${seguro(personagemEmUso(i, s)?.aba ?? i.member.displayName)}`,
        (cor as Partial<Record<string, number>>)[r.faixa.classe] ?? COR.sucesso,
      )
        .setDescription(`${dadosD20(r.rolagem)} · **${r.faixa.nome}**\n\n${r.efeito}`)
        .setFooter({
          text: 'Os negativos dos seus próprios itens e habilidades não mudam. O mestre ajusta a ficha.',
        }),
    );
  },
};

export const comandosDados = [
  rolarCmd,
  testeCmd,
  investigarCmd,
  furtividadeCmd,
  atacarCmd,
  descansarCmd,
];
