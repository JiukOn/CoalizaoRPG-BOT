import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import { ESPECIALISTAS, type Bloco, type Especialista } from './especialistas.ts';
import type { Mensagem } from './provedores/tipos.ts';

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
  /** Texto usado na busca: a pergunta e, numa continuação, as perguntas anteriores. */
  consulta: string;
  acesso: Acesso;
  ficha?: Ficha;
  foco: Foco;
  direcao: Direcao;
  /** Personagens da história citados (ou retomados de perguntas anteriores). */
  personagens: string[];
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
  /\b(?:historias?|aconteceu|acontece|acontecimentos?|campanha|cronologia|linha do tempo|eventos?|guerras?|batalhas?|lutas?|mortes?|morreu|morreram|matou|mataram|sumiu|sumiram|grupos?|onde (?:o grupo|eles|estamos)|quem (?:e|era|foi)|personage(?:m|ns)|ordem)\b/;
const SOBRE_REGRAS =
  /\b(?:regras?|testes?|dados?|d20|rolar|rolage(?:m|ns)|bonus|atributos?|dificuldades?|vantage(?:m|ns)|desvantage(?:m|ns)|fichas?|nive(?:l|is)|xp|pontos?|classes?|evolu\w*|habilidades?|item|itens|auras?|efeitos?|condic(?:ao|oes)|furtividade|investiga\w*|combates?|ataques?|defesas?|danos?|ac(?:ao|oes)|turnos?|criar|criacao)\b/;
const TEMPO_DE_REGRA =
  /\b(?:proxim\w*|seguinte|ultim\w*|atual\w*) (?:nivel|turno|rodada|teste|rolagem|ataque|evolu\w*|classe|habilidade|xp|bonus)\b|\b(?:nivel|xp|bonus|classe|atributos?|turno|rodada) (?:seguinte|atual\w*)\b|\bresultados? (?:d[aeo]s?|n[ao]s?) (?:\w+ )?(?:testes?|dados?|d20|rolage(?:m|ns))\b/g;
const DEPOIS = /\b(?:depois|apos|em seguida|seguinte|proxim\w*|pos|consequencia\w*|resultado)\b/;
const ANTES = /\b(?:antes|anterior\w*|origem|como comecou|o que levou)\b/;
const AGORA =
  /\b(?:agora|atual\w*|recente\w*|ultim\w*|onde (?:o grupo|eles|estamos) (?:esta|estao)|hoje)\b/;
const LONGA =
  /\b(?:o que aconteceu|aconteceu|resum\w*|cont[ea]\w*|expli\w*|detalh\w*|tudo|historia|como funciona|quais sao|list\w*|compar\w*|diferenca|completo|todos|todas)\b/;
const CURTA =
  /^(?:quanto|quantos|quantas|qual o valor|qual e o bonus|posso|da pra|tem como|sim ou nao)\b/;
const CONTINUA =
  /^(?:e|mas|entao|certo|ok|beleza|e sobre|e o|e a|e quanto)\b|\b(?:ele|ela|eles|elas|dele|dela|isso|disso|esse|essa)\b/;

export interface EntradaPlano {
  pergunta: string;
  acesso: Acesso;
  ficha?: Ficha;
  historico: Mensagem[];
}

const semTempoDeRegra = (texto: string) => texto.replace(TEMPO_DE_REGRA, ' ');

function direcaoDe(pergunta: string): Direcao {
  const texto = semTempoDeRegra(pergunta);
  if (DEPOIS.test(texto)) return 'depois';
  if (ANTES.test(texto)) return 'antes';
  if (AGORA.test(texto)) return 'agora';
  return null;
}

/** Lê a pergunta e decide o que buscar e como responder. */
export function planejar(base: BaseConhecimento, e: EntradaPlano): Plano {
  const texto = chaveBusca(e.pergunta);
  const anteriores = e.historico
    .filter((m) => m.papel === 'usuario')
    .slice(-2)
    .map((m) => m.texto);
  const continuacao =
    anteriores.length > 0 && (CONTINUA.test(texto) || texto.split(' ').length <= 6);

  let personagens = base.personagensCitados(e.pergunta);
  if (!personagens.length && continuacao) {
    personagens = base.personagensCitados(anteriores.join(' '));
  }

  const tempo = semTempoDeRegra(texto);
  const historia =
    SOBRE_HISTORIA.test(texto) || personagens.length > 0 || DEPOIS.test(tempo) || AGORA.test(tempo);
  const regras = SOBRE_REGRAS.test(texto);
  const foco: Foco = historia && !regras ? 'historia' : regras && !historia ? 'regras' : 'misto';

  // Numa continuação ("e o Ravi?"), vale a direção da pergunta anterior ("depois da guerra").
  const direcao =
    foco === 'regras'
      ? null
      : (direcaoDe(texto) ?? (continuacao ? direcaoDe(chaveBusca(anteriores.at(-1) ?? '')) : null));

  const tamanho: Tamanho =
    LONGA.test(texto) || e.pergunta.length > 140 || personagens.length > 1
      ? 'longa'
      : CURTA.test(texto) && e.pergunta.length < 70
        ? 'curta'
        : 'media';

  const consulta = [
    e.pergunta,
    ...(continuacao ? anteriores : anteriores.slice(-1)),
    ...personagens,
    e.ficha?.classe,
    e.ficha?.especie,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    pergunta: e.pergunta,
    consulta,
    acesso: e.acesso,
    ...(e.ficha ? { ficha: e.ficha } : {}),
    foco,
    direcao,
    personagens,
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
  curta: 'A pergunta é pontual: responda direto, em um ou dois parágrafos curtos.',
  media:
    'Responda com o detalhe que a pergunta pede, em torno de 200 a 400 palavras, usando listas só quando ajudarem.',
  longa:
    'A pergunta pede uma resposta ampla. Cubra tudo o que as informações trazem sobre o assunto, com nomes, detalhes e consequências, em até umas 900 palavras. Organize em partes com um título curto em negrito cada.',
};

/** Orientações do orquestrador para esta pergunta, em linguagem simples. */
export function orientacao(plano: Plano): string {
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
  if (plano.continuacao) {
    linhas.push(
      'A pergunta continua a conversa anterior: use o histórico para entender a que ela se refere, sem repetir o que já foi dito.',
    );
  }
  return `<orientacao>\n${linhas.join('\n')}\n</orientacao>`;
}
