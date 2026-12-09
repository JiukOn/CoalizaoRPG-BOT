import { pedirJson } from './http.ts';
import {
  ErroProvedor,
  type ModeloListado,
  type Pedido,
  type Provedor,
  type Resposta,
} from './tipos.ts';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface RespostaGemini {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
}

interface ListaGemini {
  models?: { name?: string; supportedGenerationMethods?: string[] }[];
  nextPageToken?: string;
}

/** Lista os modelos da chave que aceitam `generateContent` (até 5 páginas). */
export async function listarModelosGoogle(
  chave: string,
  sinal?: AbortSignal,
  buscar: typeof fetch = fetch,
): Promise<ModeloListado[]> {
  const modelos: ModeloListado[] = [];
  let pagina: string | undefined;
  for (let i = 0; i < 5; i++) {
    const url = `${BASE}/models?pageSize=1000${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`;
    const r = await pedirJson<ListaGemini>(
      url,
      { method: 'GET', headers: { 'x-goog-api-key': chave }, sinal },
      buscar,
    );
    for (const m of r.models ?? []) {
      if (!m.name || !(m.supportedGenerationMethods ?? []).includes('generateContent')) continue;
      const id = m.name.replace(/^models\//, '');
      modelos.push({ id, modelo: id });
    }
    pagina = r.nextPageToken;
    if (!pagina) break;
  }
  return modelos;
}

/** Gemini pela API REST `generateContent` (Google AI Studio). */
export class ProvedorGoogle implements Provedor {
  readonly nome = 'google' as const;
  private readonly chave: string;
  private readonly modelo: string;
  private readonly buscar: typeof fetch;

  constructor(chave: string, modelo: string, buscar: typeof fetch = fetch) {
    this.chave = chave;
    this.modelo = modelo;
    this.buscar = buscar;
  }

  private get cabecalhos() {
    return { 'x-goog-api-key': this.chave };
  }

  async gerar(p: Pedido): Promise<Resposta> {
    const contents = p.mensagens.map((m, i) => ({
      role: m.papel === 'usuario' ? 'user' : 'model',
      parts: [
        { text: m.texto },
        ...(p.imagem && i === p.mensagens.length - 1
          ? [{ inlineData: { mimeType: p.imagem.tipo, data: p.imagem.base64 } }]
          : []),
      ],
    }));
    const r = await pedirJson<RespostaGemini>(
      `${BASE}/models/${encodeURIComponent(this.modelo)}:generateContent`,
      {
        headers: this.cabecalhos,
        sinal: p.sinal,
        corpo: {
          systemInstruction: { parts: [{ text: p.sistema }] },
          contents,
          generationConfig: { maxOutputTokens: p.maxTokens },
        },
      },
      this.buscar,
    );
    if (r.promptFeedback?.blockReason) throw new ErroProvedor('recusado');
    const candidato = r.candidates?.[0];
    if (candidato?.finishReason === 'SAFETY' || candidato?.finishReason === 'PROHIBITED_CONTENT') {
      throw new ErroProvedor('recusado');
    }
    const texto = (candidato?.content?.parts ?? [])
      .filter((x) => !x.thought && typeof x.text === 'string')
      .map((x) => x.text)
      .join('')
      .trim();
    if (!texto) throw new ErroProvedor('indisponivel', undefined, 'resposta vazia');
    return {
      texto,
      cortada: candidato?.finishReason === 'MAX_TOKENS',
      modelo: r.modelVersion ?? this.modelo,
    };
  }

  async testar(): Promise<void> {
    // Ler os dados do modelo não gasta tokens e confirma chave e nome do modelo.
    await pedirJson(
      `${BASE}/models/${encodeURIComponent(this.modelo)}`,
      { method: 'GET', headers: this.cabecalhos },
      this.buscar,
    );
  }
}
