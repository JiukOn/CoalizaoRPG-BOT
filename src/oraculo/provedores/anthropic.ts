import Anthropic from '@anthropic-ai/sdk';
import { TEMPO_LIMITE_MS } from './http.ts';
import {
  erroDeRede,
  erroPorStatus,
  ErroProvedor,
  type ModeloListado,
  type Pedido,
  type Provedor,
  type Resposta,
} from './tipos.ts';

/** Modelos que aceitam `output_config.effort` e o fallback automático no servidor. */
const MODELOS_ATUAIS = /^claude-(?:opus-5|sonnet-5-[56]|fable-5|haiku-5-5)/;
const COM_FALLBACK = /^claude-(?:opus-5|sonnet-5-[56]|fable-5)/;

function traduzirErro(erro: unknown): ErroProvedor {
  if (erro instanceof ErroProvedor) return erro;
  if (erro instanceof Anthropic.APIConnectionTimeoutError)
    return new ErroProvedor('tempo-esgotado');
  if (erro instanceof Anthropic.APIUserAbortError) return new ErroProvedor('tempo-esgotado');
  if (erro instanceof Anthropic.APIError && typeof erro.status === 'number') {
    return erroPorStatus(erro.status, erro.message.slice(0, 200));
  }
  return erroDeRede(erro);
}

function criarCliente(chave: string): Anthropic {
  // Sem novas tentativas aqui: quem decide tentar de novo (e com qual modelo) é o seletor.
  return new Anthropic({ apiKey: chave, timeout: TEMPO_LIMITE_MS, maxRetries: 0 });
}

/** Lista os modelos da chave. */
export async function listarModelosAnthropic(
  chave: string,
  sinal?: AbortSignal,
  cliente: Anthropic = criarCliente(chave),
): Promise<ModeloListado[]> {
  try {
    const modelos: ModeloListado[] = [];
    for await (const m of cliente.models.list({ limit: 100 }, sinal ? { signal: sinal } : {})) {
      modelos.push({ id: m.id, modelo: m.id });
      if (modelos.length >= 300) break;
    }
    return modelos;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

/** Claude pela SDK oficial da Anthropic. */
export class ProvedorAnthropic implements Provedor {
  readonly nome = 'anthropic' as const;
  private readonly cliente: Anthropic;
  private readonly modelo: string;

  constructor(chave: string, modelo: string, cliente?: Anthropic) {
    this.cliente = cliente ?? criarCliente(chave);
    this.modelo = modelo;
  }

  private async pedir(
    corpo: Anthropic.Beta.MessageCreateParamsNonStreaming,
    opcoes: { signal?: AbortSignal },
    aoReceber?: (texto: string) => void,
  ): Promise<Anthropic.Beta.BetaMessage> {
    if (!aoReceber) return this.cliente.beta.messages.create(corpo, opcoes);
    let texto = '';
    return this.cliente.beta.messages
      .stream(corpo, opcoes)
      .on('text', (parte) => {
        texto += parte;
        aoReceber(texto);
      })
      .finalMessage();
  }

  async gerar(p: Pedido): Promise<Resposta> {
    const mensagens: Anthropic.Beta.BetaMessageParam[] = p.mensagens.map((m, i) => {
      const ultima = i === p.mensagens.length - 1;
      if (m.papel === 'usuario' && ultima && p.imagem) {
        return {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: p.imagem.tipo as 'image/png',
                data: p.imagem.base64,
              },
            },
            { type: 'text', text: m.texto },
          ],
        };
      }
      return { role: m.papel === 'usuario' ? 'user' : 'assistant', content: m.texto };
    });

    const atual = MODELOS_ATUAIS.test(this.modelo);
    try {
      const corpo: Anthropic.Beta.MessageCreateParamsNonStreaming = {
        model: this.modelo,
        max_tokens: p.maxTokens,
        system: p.contexto
          ? [
              { type: 'text', text: p.sistema, cache_control: { type: 'ephemeral' } },
              { type: 'text', text: p.contexto },
            ]
          : p.sistema,
        messages: mensagens,
        ...(atual
          ? {
              output_config: {
                effort: p.esforco === 'baixo' ? ('low' as const) : ('medium' as const),
              },
            }
          : {}),
        // Se o modelo recusar por política, o servidor tenta outro modelo na mesma chamada.
        ...(COM_FALLBACK.test(this.modelo)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      };
      const opcoes = p.sinal ? { signal: p.sinal } : {};
      const r = await this.pedir(corpo, opcoes, p.aoReceber);
      if (r.stop_reason === 'refusal') throw new ErroProvedor('recusado');
      const texto = r.content
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join('')
        .trim();
      if (!texto) throw new ErroProvedor('indisponivel', undefined, 'resposta vazia');
      const lidos = r.usage.cache_read_input_tokens ?? 0;
      const uso = {
        entrada: r.usage.input_tokens + lidos + (r.usage.cache_creation_input_tokens ?? 0),
        cache: lidos,
        saida: r.usage.output_tokens,
      };
      return { texto, cortada: r.stop_reason === 'max_tokens', modelo: r.model, uso };
    } catch (erro) {
      throw traduzirErro(erro);
    }
  }

  async testar(): Promise<void> {
    // Consultar o modelo não gasta tokens e confirma a chave e o nome do modelo.
    try {
      await this.cliente.models.retrieve(this.modelo);
    } catch (erro) {
      throw traduzirErro(erro);
    }
  }
}
