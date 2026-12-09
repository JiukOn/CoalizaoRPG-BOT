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

/** O mesmo pedido vai para qualquer provedor; cada adaptador só traduz o formato. */
export interface Pedido {
  sistema: string;
  mensagens: Mensagem[];
  /** Imagem anexada à última mensagem do usuário. */
  imagem?: Imagem;
  /** Teto de tokens da resposta. */
  maxTokens: number;
  /** Cancela a chamada (o seletor usa para o tempo limite de cada tentativa). */
  sinal?: AbortSignal;
}

export interface Resposta {
  texto: string;
  /** A resposta foi cortada pelo limite de tokens. */
  cortada: boolean;
  modelo: string;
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
    super(MENSAGEM_ERRO[tipo] + (detalhe ? ` (${detalhe})` : ''));
    this.name = 'ErroProvedor';
    this.tipo = tipo;
    this.status = status;
  }
}

/** Respostas padrão para os problemas conhecidos. São mostradas no Discord. */
export const MENSAGEM_ERRO: Record<TipoErroProvedor, string> = {
  'chave-invalida':
    'A chave de IA deste servidor foi recusada pelo provedor. Um administrador precisa configurar de novo com `/configurar ia chave` (ou remover com `/configurar ia remover`).',
  cota: 'A cota da chave de IA acabou ou o limite de uso foi atingido. Tente mais tarde ou peça a um administrador para conferir o plano no provedor.',
  sobrecarregado:
    'Os modelos de IA do provedor estão sobrecarregados agora (muita procura). Tente de novo em alguns minutos.',
  'tempo-esgotado':
    'O provedor de IA demorou demais para responder. Tente de novo daqui a pouco ou faça uma pergunta mais curta.',
  indisponivel: 'O serviço de IA não respondeu. Tente de novo em instantes.',
  'modelo-inexistente':
    'O modelo escolhido não existe ou não está liberado para esta chave. Um administrador pode usar `/configurar ia modelo` sem `modelo` para o bot escolher sozinho.',
  'grande-demais':
    'A pergunta, junto com a ficha e a conversa, ficou grande demais para o modelo. Use `/oraculo esquecer` ou mande uma pergunta mais curta (ou uma imagem menor).',
  recusado: 'O modelo se recusou a responder essa pergunta.',
  invalido: 'O provedor de IA recusou o pedido (modelo, endpoint ou deployment inválido?).',
  'sem-modelo':
    'Nenhum modelo de IA conseguiu responder agora. Tente de novo em alguns minutos; se continuar, um administrador pode conferir as chaves com `/configurar ia ver`.',
};

const GRANDE_DEMAIS =
  /context|too (?:long|large)|maximum.*tokens|exceeds|token limit|request entity/i;

/** Classifica um status HTTP de qualquer provedor. */
export function erroPorStatus(status: number, detalhe?: string): ErroProvedor {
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
