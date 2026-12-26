import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { termosDe, type Acesso, type BaseConhecimento } from './conhecimento.ts';
import { ESPECIALISTAS, type Bloco, type Especialista } from './especialistas.ts';
import type { Esforco, Mensagem } from './provedores/tipos.ts';
import { traduzirGirias, type Vocabulario } from './vocabulario.ts';

/**
 * Orquestrador do Oráculo. Antes de chamar a IA, ele lê a pergunta e monta um plano: do que ela
 * trata, quem é citado, se pede o que veio antes ou depois e de que tamanho deve ser a resposta.
 * Depois chama os especialistas em paralelo e junta o que cada um achou.
 */

export type Tamanho = 'curta' | 'media' | 'longa';
export type Foco = 'regras' | 'historia' | 'misto';
export type Direcao = 'depois' | 'antes' | 'agora' | null;

export interface Plano {
  pergunta: string;
  busca: string;
  /** Texto usado na busca: a pergunta e, numa continuação, as perguntas anteriores. */
  consulta: string;
  acesso: Acesso;
  ficha?: Ficha;
  foco: Foco;
  direcao: Direcao;
  /** Personagens da história citados (ou retomados de perguntas anteriores). */
  personagens: string[];
  jogador?: string;
  retrato: boolean;
  desconhecidos: string[];
  semMaterial: boolean;
  calculos: boolean;
  citados: string[];
  pessoal: boolean;
  conversa: boolean;
  esforco: Esforco;
  tamanho: Tamanho;
  /** A pergunta continua a anterior ("e o Ravi?", "e depois?"). */
  continuacao: boolean;
}

/** Limite de saída por tamanho. Modelos que "pensam" gastam parte disso antes de escrever. */
export const TOKENS_POR_TAMANHO: Record<Tamanho, number> = {
  curta: 2_500,
  media: 4_500,
  longa: 7_000,
};

const SOBRE_HISTORIA =
  /\b(?:historias?|aconteceu|acontecimentos?|campanha|cronologia|linha do tempo|sess(?:ao|oes)|eventos?|guerras?|batalhas?|lutas?|mortes?|morreu|morreram|matou|mataram|sumiu|sumiram|grupos?|onde (?:o grupo|eles|estamos)|quem (?:e|era|foi)|personage(?:m|ns)|ordem)\b/;
const SOBRE_REGRAS =
  /\b(?:regras?|testes?|dados?|d20|rolar|rolage(?:m|ns)|bonus|atributos?|dificuldades?|vantage(?:m|ns)|desvantage(?:m|ns)|fichas?|nive(?:l|is)|xp|pontos?|classes?|evolu\w*|habilidades?|item|itens|auras?|efeitos?|condic(?:ao|oes)|furtividade|investiga\w*|combates?|ataques?|defesas?|danos?|ac(?:ao|oes)|turnos?|criar|criacao|cust[ao]\w*|precos?|compr\w+|vend\w+|armas?|escudos?|armaduras?|vestimentas?|roupas?|espadas?|consumive(?:l|is)|venenos?|equipa\w*|modifica\w*|iniciativa|esquiva\w*|movimentacao|descans\w*|carga|durabilidade|critico|ouris|transevolu\w*)\b/;
const PERSONAGEM_DE_REGRA =
  /\b(?:cri\w+|mont\w+|evolu\w+|melhor\w+) (?:\w+ ){0,2}personage(?:m|ns)\b|\b(?:meus?|nossos?) personage(?:m|ns)\b/g;
const TEMPO_DE_REGRA =
  /\b(?:proxim\w*|seguinte|ultim\w*|atual\w*) (?:nivel|turno|rodada|teste|rolagem|ataque|evolu\w*|classe|habilidades?|xp|bonus|pontos?|atributos?|item|itens|passos?)\b|\b(?:nivel|xp|bonus|classe|atributos?|turno|rodada) (?:seguinte|atual\w*)\b|\bresultados? (?:d[aeo]s?|n[ao]s?) (?:\w+ )?(?:testes?|dados?|d20|rolage(?:m|ns))\b/g;
const DEPOIS = /\b(?:depois|apos|em seguida|seguinte|proxim\w*|pos|consequencia\w*|resultado)\b/;
const ANTES = /\b(?:antes|anterior\w*|origem|como comecou|o que levou)\b/;
const AGORA =
  /\b(?:agora|atual\w*|recente\w*|ultim\w*|onde (?:o grupo|eles|estamos) (?:esta|estao)|hoje)\b/;
const LONGA =
  /\b(?:o que aconteceu|aconteceu|resum\w*|cont[ea]\w*|expli\w*|detalh\w*|tudo|historia|como funciona|quais sao|list\w*|compar\w*|diferenca|completo|todos|todas)\b/;
const CURTA =
  /^(?:quanto|quantos|quantas|qual o valor|qual e o bonus|posso|da pra|tem como|sim ou nao)\b/;
const REGRA_AMPLA = /\b(?:tudo|resum\w*|detalh\w*|completo|compar\w*|todos|todas|passo a passo)\b/;
const CONVERSA =
  /^(?:(?:oi+|ola|opa|e ai|bom dia|boa tarde|boa noite|obrigad[oa]|muito|brigad[oa]|valeu|vlw|tchau|ate mais|beleza|blz|ok|certo|legal|show|entendi|tudo bem|oraculo)(?: |$))+$/;
const PERGUNTA_GERAL =
  /^(?:como funciona\w*|o que (?:faz\w*|e|sao|significa\w*)|qua(?:l|is) (?:e|sao|o|a|os|as)|quanto (?:e|custa)|quem|onde|list\w+|expli\w+|me expli\w+)\b/;
const PESSOAL =
  /\b(?:eu|meus?|minhas?|mim|comigo|posso|devo|deveria|tenho|consigo|preciso|quero|vou|fichas?|recomend\w*|suger\w*|melhor\w*|falta\w*|compensa|vale a pena)\b/;
const CONTINUA =
  /^(?:e|mas|entao|certo|ok|beleza|e sobre|e o|e a|e quanto)\b|\b(?:ele|ela|eles|elas|dele|dela|isso|disso|esse|essa)\b/;

const PRONOME = /\b(?:ele|ela|eles|elas|dele|dela|deles|delas|nele|nela)\b/;
const EU_FIZ =
  /\b(?:fiz|fui|estive|cheguei|apareci|participei|lutei|matei|conheci|encontrei|vivi|aconteceu comigo|fizemos|fomos|chegamos|enfrentamos|conhecemos|encontramos)\b/;
const MEU_PASSADO =
  /\b(?:meu personagem|minha|eu)\b.*\b(?:estava|passei|aparec\w+|aparic(?:ao|oes)|particip\w+|historia|jornada|trajetoria)\b/;
const RETRATO =
  /^(?:(?:me )?(?:fal[ae]|cont[ae]|diga|explique)(?: me)? (?:sobre|d[aeo]|mais sobre) |(?:e )?quem (?:e|era|foi) )/;
const CALCULOS =
  /\b(?:pontos?|atributos?|bonus|distribu\w+|transevolu\w*|evolu\w*|melhor\w*|vit|dex|crm|frc|int|res|pre|enr|vitalidade|destreza|carisma|forca|inteligencia|resiliencia|precisao|energia)\b/;

export interface EntradaPlano {
  pergunta: string;
  acesso: Acesso;
  ficha?: Ficha;
  historico: Mensagem[];
  comImagem?: boolean;
  vocabulario?: Vocabulario;
}

const semTempoDeRegra = (texto: string) => texto.replace(TEMPO_DE_REGRA, ' ');

function direcaoDe(pergunta: string): Direcao {
  const texto = semTempoDeRegra(pergunta);
  if (DEPOIS.test(texto)) return 'depois';
  if (ANTES.test(texto)) return 'antes';
  if (AGORA.test(texto)) return 'agora';
  return null;
}

function jogadorNaHistoria(base: BaseConhecimento, ficha?: Ficha): string | undefined {
  if (!ficha) return undefined;
  const nome = ficha.nome ?? ficha.aba;
  const inteiro = chaveBusca(nome);
  return (
    base.personagens.get(inteiro) ?? base.personagens.get(inteiro.split(/[^a-z0-9]+/)[0] ?? '')
  );
}

function herdarPersonagens(
  base: BaseConhecimento,
  historico: Mensagem[],
  comPronome: boolean,
  acesso: Acesso,
): string[] {
  const perguntas = historico.filter((m) => m.papel === 'usuario').slice(-2);
  const daUltima = base.personagensCitados(perguntas.at(-1)?.texto ?? '', acesso);
  const dasPerguntas = daUltima.length
    ? daUltima
    : base.personagensCitados(perguntas[0]?.texto ?? '', acesso);
  if (!comPronome || dasPerguntas.length > 1) return dasPerguntas;
  const resposta = historico.at(-1);
  if (resposta?.papel !== 'assistente') return dasPerguntas;
  const daResposta = base
    .personagensCitados(resposta.texto, acesso)
    .filter((p) => !dasPerguntas.includes(p));
  return [...dasPerguntas, ...daResposta.slice(0, 1)];
}

function nomesDesconhecidos(
  base: BaseConhecimento,
  pergunta: string,
  corrigida: string,
  e: EntradaPlano,
): string[] {
  if (e.acesso === 'mestre') return [];
  const daFicha = chaveBusca(JSON.stringify(e.ficha ?? {}));
  const nomes = [...pergunta.matchAll(/(?<=[\p{Ll}\d,] )\p{Lu}\p{Ll}{3,}/gu)].map((m) => m[0]);
  return nomes
    .filter(
      (n) =>
        corrigida.includes(n) &&
        !base.vocabulario.tem(n) &&
        !e.vocabulario?.tem(n) &&
        !daFicha.includes(chaveBusca(n)),
    )
    .slice(0, 3);
}

/** Lê a pergunta e decide o que buscar e como responder. */
export function planejar(base: BaseConhecimento, e: EntradaPlano): Plano {
  const corrigida = (e.vocabulario ?? base.vocabulario).corrigir(e.pergunta);
  const citados = base
    .eventosCitados(corrigida)
    .filter((x) => e.acesso === 'mestre' || x.acesso === 'publico');
  const inteiro = chaveBusca(corrigida);
  const texto = citados.reduce(
    (t, x) => t.replace(chaveBusca(x.titulo.replace(/^Documento: /, '')), 'evento'),
    inteiro,
  );
  const anteriores = e.historico
    .filter((m) => m.papel === 'usuario')
    .slice(-2)
    .map((m) => m.texto);
  const continuacao =
    anteriores.length > 0 && (CONTINUA.test(texto) || texto.split(' ').length <= 6);

  const nomeados = base.personagensCitados(corrigida, e.acesso);
  let personagens = nomeados;
  if (!personagens.length && continuacao) {
    personagens = herdarPersonagens(base, e.historico, PRONOME.test(texto), e.acesso);
  }
  const jogador = jogadorNaHistoria(base, e.ficha);
  const euNaHistoria = !!jogador && (EU_FIZ.test(texto) || MEU_PASSADO.test(texto));
  if (euNaHistoria && !personagens.includes(jogador)) personagens = [jogador, ...personagens];

  const conversa = !e.comImagem && CONVERSA.test(texto.replace(/[^a-z0-9]+/g, ' ').trim());
  const pessoal = PESSOAL.test(texto) || !PERGUNTA_GERAL.test(texto);
  const tempo = semTempoDeRegra(texto);
  const historia =
    SOBRE_HISTORIA.test(texto.replace(PERSONAGEM_DE_REGRA, ' ')) ||
    personagens.length > 0 ||
    DEPOIS.test(tempo) ||
    AGORA.test(tempo);
  const regras =
    SOBRE_REGRAS.test(`${texto} ${traduzirGirias(texto)}`) ||
    texto.search(PERSONAGEM_DE_REGRA) >= 0;
  const foco: Foco = historia && !regras ? 'historia' : regras && !historia ? 'regras' : 'misto';

  // Numa continuação ("e o Ravi?"), vale a direção da pergunta anterior ("depois da guerra").
  const direcao =
    foco === 'regras'
      ? null
      : (direcaoDe(texto) ?? (continuacao ? direcaoDe(chaveBusca(anteriores.at(-1) ?? '')) : null));

  const tamanho: Tamanho =
    conversa || (CURTA.test(texto) && e.pergunta.length < 70)
      ? 'curta'
      : (foco === 'regras' ? REGRA_AMPLA : LONGA).test(texto) ||
          e.pergunta.length > 140 ||
          nomeados.length > 1
        ? 'longa'
        : 'media';
  const esforco: Esforco =
    tamanho === 'curta' || (tamanho === 'media' && foco === 'regras' && !(e.ficha && pessoal))
      ? 'baixo'
      : 'medio';

  const ultimaResposta = e.historico.at(-1);
  if (continuacao && direcao && direcao !== 'agora' && !citados.length && !nomeados.length) {
    const contados =
      ultimaResposta?.papel === 'assistente'
        ? base
            .eventosCitados(ultimaResposta.texto)
            .filter((x) => x.tipo === 'evento' && (e.acesso === 'mestre' || x.acesso === 'publico'))
        : [];
    const limite = direcao === 'depois' ? contados.at(-1) : contados[0];
    if (limite) citados.push(limite);
  }

  const desconhecidos = nomesDesconhecidos(base, e.pergunta, corrigida, e);
  const consulta = [
    corrigida,
    ...(continuacao ? anteriores : termosDe(e.pergunta).length < 3 ? anteriores.slice(-1) : []),
    ...personagens,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    pergunta: e.pergunta,
    busca: corrigida,
    consulta,
    acesso: e.acesso,
    ...(e.ficha ? { ficha: e.ficha } : {}),
    foco,
    direcao,
    personagens,
    ...(euNaHistoria ? { jogador } : {}),
    retrato: personagens.length > 0 && RETRATO.test(texto),
    desconhecidos,
    semMaterial:
      desconhecidos.length > 0 && !personagens.length && !citados.length && RETRATO.test(texto),
    calculos: !!e.ficha && pessoal && foco !== 'historia' && CALCULOS.test(texto),
    citados: citados.map((x) => x.id),
    pessoal,
    conversa,
    esforco,
    tamanho,
    continuacao,
  };
}

/** Roda os especialistas ao mesmo tempo. Um especialista que falha é ignorado. */
export async function consultarEspecialistas(
  plano: Plano,
  ctx: { base: BaseConhecimento; catalogo: Catalogo },
  especialistas: readonly Especialista[] = ESPECIALISTAS,
): Promise<Bloco[]> {
  const resultados = await Promise.allSettled(especialistas.map((x) => x.executar(plano, ctx)));
  return resultados.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
}

const GUIA_TAMANHO: Record<Tamanho, string> = {
  curta: 'Responda direto, em um ou dois parágrafos curtos.',
  media: 'Responda com o detalhe que a pergunta pede, em torno de 150 a 300 palavras.',
  longa:
    'A pergunta pede uma resposta ampla. Cubra o que as informações trazem sobre o assunto, com nomes, detalhes e consequências, em até umas 900 palavras. Se houver mais de um assunto ou momento, separe em partes com um título curto em negrito.',
};

/** Orientações do orquestrador para esta pergunta, em linguagem simples. */
export function orientacao(plano: Plano): string {
  if (plano.conversa) {
    return '<orientacao>\nÉ só conversa, não uma consulta: responda em uma ou duas frases, no tom do Oráculo.\n</orientacao>';
  }
  const linhas = [GUIA_TAMANHO[plano.tamanho]];
  if (plano.direcao === 'depois') {
    linhas.push(
      'A pergunta é sobre o que veio depois: conte os eventos seguintes em ordem cronológica, do mais próximo ao mais distante, dizendo quem participou de cada um.',
    );
  } else if (plano.direcao === 'antes') {
    linhas.push(
      'A pergunta é sobre o que veio antes: conte os eventos anteriores em ordem cronológica.',
    );
  } else if (plano.direcao === 'agora') {
    linhas.push(
      'A pergunta é sobre o momento atual: o último evento da linha do tempo é o presente.',
    );
  }
  if (plano.personagens.length) {
    linhas.push(
      `Personagens em foco: ${plano.personagens.join(', ')}. Use a lista de quem aparece em cada evento para dizer com precisão o que cada um fez e quando; não atribua a um personagem o que outro fez.`,
    );
  }
  if (plano.jogador) {
    linhas.push(
      `Quem pergunta joga com ${plano.jogador}: "eu", "nós" e "meu personagem" na história se referem a ${plano.jogador} e ao grupo.`,
    );
  }
  if (plano.desconhecidos.length) {
    linhas.push(
      `Estes nomes não aparecem no material do jogo: ${plano.desconhecidos.join(', ')}. Diga que não os conhece, sem inventar nada sobre eles.`,
    );
  }
  if (plano.continuacao) {
    linhas.push(
      'A pergunta continua a conversa anterior: use o histórico para entender a que ela se refere, sem repetir o que já foi dito.',
    );
  }
  return `<orientacao>\n${linhas.join('\n')}\n</orientacao>`;
}
