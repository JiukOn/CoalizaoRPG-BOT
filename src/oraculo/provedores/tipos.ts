export const PROVEDORES = ['google', 'anthropic', 'azure'] as const;
export type NomeProvedor = (typeof PROVEDORES)[number];

export const NOME_PROVEDOR: Record<NomeProvedor, string> = {
  google: 'Google (Gemini)',
  anthropic: 'Anthropic (Claude)',
  azure: 'Azure OpenAI / Foundry',
};

/** Modelo usado quando o servidor não escolhe outro. No Azure é o nome do deployment, sem padrão. */
export const MODELO_PADRAO: Record<NomeProvedor, string | null> = {
  google: 'gemini-3.8-flash',
  anthropic: 'claude-opus-5-5',
  azure: null,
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
}

export interface Resposta {
  texto: string;
  /** A resposta foi cortada pelo limite de tokens. */
  cortada: boolean;
  modelo: string;
}

/** Credenciais guardadas (cifradas) por servidor. */
export interface Credenciais {
  chave: string;
  /** Só Azure: https://<recurso>.openai.azure.com ou .services.ai.azure.com */
  endpoint?: string;
}

export interface Provedor {
  readonly nome: NomeProvedor;
  gerar(pedido: Pedido): Promise<Resposta>;
  /** Confere a chave com a chamada mais barata possível. Lança ErroProvedor se falhar. */
  testar(): Promise<void>;
}

export type TipoErroProvedor = 'chave-invalida' | 'cota' | 'indisponivel' | 'recusado' | 'invalido';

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

const MENSAGEM_ERRO: Record<TipoErroProvedor, string> = {
  'chave-invalida':
    'A chave de IA deste servidor foi recusada pelo provedor. Um administrador precisa configurar de novo com `/configurar ia`.',
  cota: 'A cota da chave de IA acabou ou o limite de uso foi atingido. Tente mais tarde.',
  indisponivel: 'O serviço de IA não respondeu. Tente de novo em instantes.',
  recusado: 'O modelo se recusou a responder essa pergunta.',
  invalido: 'O provedor de IA recusou o pedido (modelo, endpoint ou deployment inválido?).',
};

/** Classifica um status HTTP de qualquer provedor. */
export function erroPorStatus(status: number, detalhe?: string): ErroProvedor {
  if (status === 401 || status === 403) return new ErroProvedor('chave-invalida', status);
  if (status === 429) return new ErroProvedor('cota', status);
  if (status === 400 || status === 404 || status === 422) {
    return new ErroProvedor('invalido', status, detalhe);
  }
  return new ErroProvedor('indisponivel', status);
}
