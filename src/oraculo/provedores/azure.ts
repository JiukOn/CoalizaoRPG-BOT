import { pedirEventos, pedirJson } from './http.ts';
import {
  ErroProvedor,
  sistemaInteiro,
  type ModeloListado,
  type Pedido,
  type Provedor,
  type Resposta,
} from './tipos.ts';

interface RespostaChat {
  choices?: {
    message?: { content?: string | null; refusal?: string | null };
    finish_reason?: string;
  }[];
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
}

interface ParteChat {
  choices?: {
    delta?: { content?: string | null; refusal?: string | null };
    finish_reason?: string | null;
  }[];
  model?: string;
  usage?: RespostaChat['usage'] | null;
}

const semTransmissao = new Set<string>();

/** Aceita só endpoints da Azure, para a chave nunca ser enviada a outro lugar. */
export function normalizarEndpointAzure(texto: string): string | null {
  let url: URL;
  try {
    url = new URL(texto.trim());
  } catch {
    return null;
  }
  const hostOk =
    /\.(openai\.azure\.com|services\.ai\.azure\.com|cognitiveservices\.azure\.com)$/.test(
      url.hostname,
    );
  if (url.protocol !== 'https:' || !hostOk) return null;
  return `https://${url.hostname}`;
}

/**
 * Lista os deployments do recurso (o nome que vai em `model`) com o modelo de cada um.
 * Usa a API de gerenciamento por chave; se o recurso não a oferecer, devolve lista vazia.
 */
export async function listarDeploymentsAzure(
  chave: string,
  endpoint: string,
  sinal?: AbortSignal,
  buscar: typeof fetch = fetch,
): Promise<ModeloListado[]> {
  const base = normalizarEndpointAzure(endpoint);
  if (!base) throw new ErroProvedor('invalido', undefined, 'endpoint da Azure inválido');
  const r = await pedirJson<{ data?: { id?: string; model?: string; status?: string }[] }>(
    `${base}/openai/deployments?api-version=2022-12-01`,
    { method: 'GET', headers: { 'api-key': chave }, sinal },
    buscar,
  );
  return (r.data ?? [])
    .filter((d) => d.id && (!d.status || d.status === 'succeeded'))
    .map((d) => ({ id: d.id ?? '', modelo: d.model ?? d.id ?? '' }));
}

/** Azure OpenAI / Foundry pela API v1 (compatível com Chat Completions), autenticada por `api-key`. */
export class ProvedorAzure implements Provedor {
  readonly nome = 'azure' as const;
  private readonly chave: string;
  private readonly url: string;
  private readonly deployment: string;
  private readonly buscar: typeof fetch;

  constructor(chave: string, endpoint: string, deployment: string, buscar: typeof fetch = fetch) {
    const base = normalizarEndpointAzure(endpoint);
    if (!base) throw new ErroProvedor('invalido', undefined, 'endpoint da Azure inválido');
    this.chave = chave;
    this.url = `${base}/openai/v1/chat/completions`;
    this.deployment = deployment;
    this.buscar = buscar;
  }

  private async chamar(corpo: Record<string, unknown>, sinal?: AbortSignal): Promise<RespostaChat> {
    return pedirJson<RespostaChat>(
      this.url,
      { headers: { 'api-key': this.chave }, corpo: { model: this.deployment, ...corpo }, sinal },
      this.buscar,
    );
  }

  private async transmitir(
    corpo: Record<string, unknown>,
    aoReceber: (texto: string) => void,
    sinal?: AbortSignal,
  ): Promise<RespostaChat> {
    let content = '';
    let refusal = '';
    let fim: string | undefined;
    const r: RespostaChat = {};
    await pedirEventos(
      this.url,
      {
        headers: { 'api-key': this.chave },
        corpo: {
          model: this.deployment,
          ...corpo,
          stream: true,
          stream_options: { include_usage: true },
        },
        sinal,
      },
      (evento) => {
        const parte = evento as ParteChat;
        if (parte.model) r.model = parte.model;
        if (parte.usage) r.usage = parte.usage;
        const escolha = parte.choices?.[0];
        if (!escolha) return;
        if (escolha.finish_reason) fim = escolha.finish_reason;
        refusal += escolha.delta?.refusal ?? '';
        if (!escolha.delta?.content) return;
        content += escolha.delta.content;
        aoReceber(content);
      },
      this.buscar,
    );
    r.choices = [{ message: { content, refusal }, ...(fim ? { finish_reason: fim } : {}) }];
    return r;
  }

  private async responder(corpo: Record<string, unknown>, p: Pedido): Promise<RespostaChat> {
    const alvo = `${this.url}|${this.deployment}`;
    if (!p.aoReceber || semTransmissao.has(alvo)) return this.chamar(corpo, p.sinal);
    try {
      return await this.transmitir(corpo, p.aoReceber, p.sinal);
    } catch (erro) {
      if (!(erro instanceof ErroProvedor) || erro.tipo !== 'invalido') throw erro;
      const r = await this.chamar(corpo, p.sinal);
      semTransmissao.add(alvo);
      return r;
    }
  }

  async gerar(p: Pedido): Promise<Resposta> {
    const mensagens = p.mensagens.map((m, i) => {
      const ultima = i === p.mensagens.length - 1;
      if (m.papel === 'usuario' && ultima && p.imagem) {
        return {
          role: 'user',
          content: [
            { type: 'text', text: m.texto },
            {
              type: 'image_url',
              image_url: { url: `data:${p.imagem.tipo};base64,${p.imagem.base64}` },
            },
          ],
        };
      }
      return { role: m.papel === 'usuario' ? 'user' : 'assistant', content: m.texto };
    });
    const r = await this.responder(
      {
        messages: [{ role: 'system', content: sistemaInteiro(p) }, ...mensagens],
        max_completion_tokens: p.maxTokens,
      },
      p,
    );
    const escolha = r.choices?.[0];
    if (escolha?.message?.refusal || escolha?.finish_reason === 'content_filter') {
      throw new ErroProvedor('recusado');
    }
    const texto = escolha?.message?.content?.trim();
    if (!texto) throw new ErroProvedor('indisponivel', undefined, 'resposta vazia');
    return {
      texto,
      cortada: escolha?.finish_reason === 'length',
      modelo: r.model ?? this.deployment,
      ...(r.usage
        ? {
            uso: {
              entrada: r.usage.prompt_tokens ?? 0,
              cache: r.usage.prompt_tokens_details?.cached_tokens ?? 0,
              saida: r.usage.completion_tokens ?? 0,
            },
          }
        : {}),
    };
  }

  async testar(): Promise<void> {
    // O deployment só é confirmado com uma chamada real; pedimos o mínimo.
    await this.chamar({
      messages: [{ role: 'user', content: 'Responda apenas: ok' }],
      max_completion_tokens: 16,
    });
  }
}
