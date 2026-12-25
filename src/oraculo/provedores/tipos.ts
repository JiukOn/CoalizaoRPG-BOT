export const PROVEDORES = ['google', 'anthropic', 'azure'] as const;
export type NomeProvedor = (typeof PROVEDORES)[number];

export const NOME_PROVEDOR: Record<NomeProvedor, string> = {
  google: 'Google (Gemini)',
  anthropic: 'Anthropic (Claude)',
  azure: 'Azure OpenAI / Foundry',
};

/**
 * Modelos de reserva, usados só quando não dá para listar os modelos da chave. Normalmente o
 * seletor (`seletor.ts`) descobre os modelos disponíveis e escolhe sozinho. No Azure o modelo
 * é o nome do deployment, então não há reserva.
 */
export const MODELOS_RESERVA: Record<NomeProvedor, readonly string[]> = {
  google: [
    'gemini-flash-latest',
    'gemini-2.5-flash',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
  ],
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
  azure: [],
};

export interface Imagem {
  /** Ex.: image/png. */
  tipo: string;
  /** Conteúdo em base64. */
  base64: string;
}

export interface Mensagem {
  papel: 'usuario' | 'assistente';
  texto: string;
}

export type Esforco = 'baixo' | 'medio';

export interface Uso {
  entrada: number;
  cache: number;
  saida: number;
}

/** O mesmo pedido vai para qualquer provedor; cada adaptador só traduz o formato. */
export interface Pedido {
  sistema: string;
  contexto?: string;
  esforco?: Esforco;
  mensagens: Mensagem[];
  /** Imagem anexada à última mensagem do usuário. */
  imagem?: Imagem;
  /** Teto de tokens da resposta. */
  maxTokens: number;
  /** Cancela a chamada (o seletor usa para o tempo limite de cada tentativa). */
  sinal?: AbortSignal;
  aoReceber?: (textoAteAqui: string) => void;
}

export function sistemaInteiro(p: Pedido): string {
  return p.contexto ? `${p.sistema}\n\n${p.contexto}` : p.sistema;
}

export interface Resposta {
  texto: string;
  /** A resposta foi cortada pelo limite de tokens. */
  cortada: boolean;
  modelo: string;
  uso?: Uso;
  /** Quantos modelos foram tentados até esta resposta (1 = o primeiro respondeu). */
  tentativas?: number;
  /** Provedor que respondeu (com várias chaves, pode não ser o preferido). */
  provedor?: NomeProvedor;
}

/** Um modelo disponível para a chave. No Azure, `id` é o deployment e `modelo` o modelo por trás dele. */
export interface ModeloListado {
  id: string;
  modelo: string;
}

/** Credenciais guardadas (cifradas) por servidor. */
export interface Credenciais {
  chave: string;
  /** Só Azure: https://<recurso>.openai.azure.com ou .services.ai.azure.com */
  endpoint?: string;
  /** Modelo preferido deste provedor (no Azure, o deployment). Sem ele, o bot escolhe. */
  modelo?: string;
}

export interface Provedor {
  readonly nome: NomeProvedor;
  gerar(pedido: Pedido): Promise<Resposta>;
  /** Confere a chave com a chamada mais barata possível. Lança ErroProvedor se falhar. */
  testar(): Promise<void>;
}

export type TipoErroProvedor =
  | 'chave-invalida'
  | 'cota'
  | 'sobrecarregado'
  | 'tempo-esgotado'
  | 'indisponivel'
  | 'modelo-inexistente'
  | 'grande-demais'
  | 'recusado'
  | 'invalido'
  | 'sem-modelo';

/**
 * Erros em que vale tentar outro modelo. Chave inválida, recusa e pedido grande demais não
 * mudam trocando de modelo, então param na hora.
 */
export const TENTAR_OUTRO_MODELO: ReadonlySet<TipoErroProvedor> = new Set([
  'cota',
  'sobrecarregado',
  'tempo-esgotado',
  'indisponivel',
  'modelo-inexistente',
  'invalido',
]);

/** Erro do provedor de IA já classificado, com mensagem segura para o Discord (nunca inclui a chave). */
export class ErroProvedor extends Error {
  readonly tipo: TipoErroProvedor;
  readonly status: number | undefined;

  constructor(tipo: TipoErroProvedor, status?: number, detalhe?: string) {
    super(MENSAGEM_ERRO[tipo] + (detalhe ? `\nDetalhe: ${limparDetalhe(detalhe)}.` : ''));
    this.name = 'ErroProvedor';
    this.tipo = tipo;
    this.status = status;
  }
}

/**
 * Nome de modelo para mostrar no Discord: "gemini-2.5-flash" vira "Gemini 2.5 Flash" e
 * "claude-haiku-5-5" vira "Claude Haiku 5.5". O identificador exato continua sendo usado nas chamadas.
 */
export function nomeModelo(id: string): string {
  return id
    .replace(/^models\//, '')
    .replace(/(\d)[-_](?=\d(?:\D|$))/g, '$1.')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((p) => (/^(gpt|o\d)/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

/** Detalhes técnicos (de provedores ou do bot) sem hífens nem sublinhados soltos. */
function limparDetalhe(texto: string): string {
  return texto
    .replace(/`/g, '')
    .replace(/[-_–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '');
}

/** Como cada falha aparece no resumo de tentativas ("Gemini 2.5 Flash: sobrecarregado"). */
export const NOME_FALHA: Record<TipoErroProvedor, string> = {
  'chave-invalida': 'chave recusada',
  cota: 'cota esgotada',
  sobrecarregado: 'sobrecarregado',
  'tempo-esgotado': 'demorou demais',
  indisponivel: 'fora do ar',
  'modelo-inexistente': 'modelo não liberado',
  'grande-demais': 'pedido grande demais',
  recusado: 'recusou responder',
  invalido: 'pedido recusado',
  'sem-modelo': 'nenhum modelo',
};

/** Respostas padrão para os problemas conhecidos. São mostradas no Discord. */
export const MENSAGEM_ERRO: Record<TipoErroProvedor, string> = {
  'chave-invalida':
    'O provedor recusou a sua chave de IA. Cadastre a chave de novo com `/ia chave` ou apague com `/ia remover`.',
  cota: 'A cota da sua chave de IA acabou ou o limite de uso foi atingido. Tente mais tarde, ou confira o seu plano no painel do provedor.',
  sobrecarregado:
    'Os modelos de IA do provedor estão sobrecarregados agora. Tente de novo em alguns minutos.',
  'tempo-esgotado':
    'O provedor de IA demorou demais para responder. Tente de novo daqui a pouco ou faça uma pergunta mais curta.',
  indisponivel: 'O serviço de IA não respondeu. Tente de novo em instantes.',
  'modelo-inexistente':
    'O modelo escolhido não existe ou não está liberado para a sua chave. Use `/ia modelo` com o campo modelo vazio para o bot voltar a escolher sozinho.',
  'grande-demais':
    'A pergunta, somada à ficha e à conversa, ficou grande demais para o modelo. Use `/oraculo esquecer` ou mande uma pergunta mais curta, ou uma imagem menor.',
  recusado: 'O modelo se recusou a responder essa pergunta. Tente perguntar de outro jeito.',
  invalido:
    'O provedor de IA recusou o pedido. Confira o modelo, o endpoint ou o deployment em `/ia ver`.',
  'sem-modelo':
    'Nenhum modelo de IA conseguiu responder agora. Tente de novo em alguns minutos. Se continuar, confira as suas chaves com `/ia ver`.',
};

const GRANDE_DEMAIS =
  /context|too (?:long|large)|maximum.*tokens|exceeds|token limit|request entity/i;

const SEM_CREDITO = /credit balance|billing|insufficient (?:funds|quota)/i;

const CHAVE_RECUSADA = /api key (?:not valid|invalid|expired|not found)/i;

/** Classifica um status HTTP de qualquer provedor. */
export function erroPorStatus(status: number, detalhe?: string): ErroProvedor {
  if (status === 400 && CHAVE_RECUSADA.test(detalhe ?? '')) {
    return new ErroProvedor('chave-invalida', status);
  }
  if (status === 402 || (status === 400 && SEM_CREDITO.test(detalhe ?? ''))) {
    return new ErroProvedor('cota', status);
  }
  if (status === 401 || status === 403) return new ErroProvedor('chave-invalida', status);
  if (status === 429) return new ErroProvedor('cota', status);
  if (status === 404) return new ErroProvedor('modelo-inexistente', status, detalhe);
  if (status === 413 || ((status === 400 || status === 422) && GRANDE_DEMAIS.test(detalhe ?? ''))) {
    return new ErroProvedor('grande-demais', status);
  }
  if (status === 400 || status === 422) return new ErroProvedor('invalido', status, detalhe);
  if (status === 503 || status === 529) return new ErroProvedor('sobrecarregado', status);
  if (status === 408 || status === 504) return new ErroProvedor('tempo-esgotado', status);
  return new ErroProvedor('indisponivel', status);
}

/** Classifica falhas de rede do fetch: tempo limite ou sem conexão. */
export function erroDeRede(erro: unknown): ErroProvedor {
  if (erro instanceof ErroProvedor) return erro;
  const nome = erro instanceof Error ? erro.name : '';
  if (nome === 'TimeoutError' || nome === 'AbortError') return new ErroProvedor('tempo-esgotado');
  return new ErroProvedor('indisponivel');
}
