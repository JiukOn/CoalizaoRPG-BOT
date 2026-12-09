import Anthropic from '@anthropic-ai/sdk';
import { TEMPO_LIMITE_MS } from './http.ts';
import { ErroProvedor, type Pedido, type Provedor, type Resposta } from './tipos.ts';

/** Modelos que aceitam `output_config.effort` e o fallback automático no servidor. */
const MODELOS_ATUAIS = /^claude-(?:opus-5|sonnet-5-5|fable-5|haiku-5-5)/;
const COM_FALLBACK = /^claude-(?:opus-5|sonnet-5-5|fable-5)/;

function traduzirErro(erro: unknown): ErroProvedor {
  if (erro instanceof ErroProvedor) return erro;
  if (
    erro instanceof Anthropic.AuthenticationError ||
    erro instanceof Anthropic.PermissionDeniedError
  ) {
    return new ErroProvedor('chave-invalida', erro.status);
  }
  if (erro instanceof Anthropic.RateLimitError) return new ErroProvedor('cota', erro.status);
  if (erro instanceof Anthropic.BadRequestError || erro instanceof Anthropic.NotFoundError) {
    return new ErroProvedor('invalido', erro.status, erro.message.slice(0, 200));
  }
  if (erro instanceof Anthropic.APIError) {
    return new ErroProvedor(
      'indisponivel',
      typeof erro.status === 'number' ? erro.status : undefined,
    );
  }
  return new ErroProvedor('indisponivel');
}

/** Claude pela SDK oficial da Anthropic. */
export class ProvedorAnthropic implements Provedor {
  readonly nome = 'anthropic' as const;
  private readonly cliente: Anthropic;
  private readonly modelo: string;

  constructor(chave: string, modelo: string, cliente?: Anthropic) {
    this.cliente =
      cliente ?? new Anthropic({ apiKey: chave, timeout: TEMPO_LIMITE_MS, maxRetries: 1 });
    this.modelo = modelo;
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
      const r = await this.cliente.beta.messages.create({
        model: this.modelo,
        max_tokens: p.maxTokens,
        system: p.sistema,
        messages: mensagens,
        ...(atual ? { output_config: { effort: 'medium' as const } } : {}),
        // Se o modelo recusar por política, o servidor tenta outro modelo na mesma chamada.
        ...(COM_FALLBACK.test(this.modelo)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      });
      if (r.stop_reason === 'refusal') throw new ErroProvedor('recusado');
      const texto = r.content
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join('')
        .trim();
      if (!texto) throw new ErroProvedor('indisponivel', undefined, 'resposta vazia');
      return { texto, cortada: r.stop_reason === 'max_tokens', modelo: r.model };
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
