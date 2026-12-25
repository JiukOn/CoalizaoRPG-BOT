import { readFileSync } from 'node:fs';
import { JWT } from 'google-auth-library';
import { z } from 'zod';
import type { Celula, Grade } from './grade.ts';

export type TipoErroPlanilha = 'nao-encontrada' | 'sem-permissao' | 'indisponivel' | 'invalido';

/** Erro do Google Sheets já classificado, para o bot responder algo útil ao jogador. */
export class ErroPlanilha extends Error {
  readonly tipo: TipoErroPlanilha;
  readonly status: number | undefined;

  constructor(tipo: TipoErroPlanilha, mensagem: string, status?: number, cause?: unknown) {
    super(mensagem, { cause });
    this.name = 'ErroPlanilha';
    this.tipo = tipo;
    this.status = status;
  }
}

const credenciaisSchema = z.object({
  client_email: z.email(),
  private_key: z.string().includes('PRIVATE KEY'),
});

export const ESCOPO_LEITURA = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const ESCOPO_ESCRITA = 'https://www.googleapis.com/auth/spreadsheets';

/** Operações de baixo nível que o resto do bot usa. Separadas em interface para facilitar testes. */
export interface ApiPlanilha {
  listarAbas(): Promise<string[]>;
  lerIntervalos(intervalos: readonly string[]): Promise<Grade[]>;
  escreverCelulas(valores: readonly { intervalo: string; valor: string | number }[]): Promise<void>;
  duplicarAba(modelo: string, titulo: string): Promise<number>;
  apagarAba(id: number): Promise<void>;
}

export interface OpcoesCliente {
  planilhaId: string;
  arquivoCredenciais: string;
  somenteLeitura?: boolean;
  /** Tentativas extras em erros temporários (limite de uso, instabilidade). */
  tentativas?: number;
}

function statusDe(erro: unknown): number | undefined {
  const e = erro as { status?: unknown; response?: { status?: unknown } };
  const s = e.response?.status ?? e.status;
  return typeof s === 'number' ? s : undefined;
}

function classificar(erro: unknown): ErroPlanilha {
  if (erro instanceof ErroPlanilha) return erro;
  const status = statusDe(erro);
  if (status === 404) {
    return new ErroPlanilha(
      'nao-encontrada',
      'Não encontrei a planilha ou a aba pedida.',
      status,
      erro,
    );
  }
  if (status === 401 || status === 403) {
    return new ErroPlanilha(
      'sem-permissao',
      'O bot não tem acesso à planilha. Um administrador precisa compartilhar a planilha com a conta de serviço que aparece em `/configurar ver`.',
      status,
      erro,
    );
  }
  if (status === 400) {
    return new ErroPlanilha(
      'invalido',
      'A planilha recusou o pedido do bot. Avise o mestre.',
      status,
      erro,
    );
  }
  return new ErroPlanilha(
    'indisponivel',
    'O Google Planilhas não respondeu. Tente de novo em instantes.',
    status,
    erro,
  );
}

const temporario = (e: ErroPlanilha) =>
  e.tipo === 'indisponivel' && (e.status === undefined || e.status === 429 || e.status >= 500);

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cliente REST do Google Sheets v4 autenticado por conta de serviço. */
export class ClientePlanilha implements ApiPlanilha {
  private readonly auth: JWT;
  private readonly base: string;
  private readonly tentativas: number;

  constructor(opcoes: OpcoesCliente) {
    const bruto: unknown = JSON.parse(readFileSync(opcoes.arquivoCredenciais, 'utf8'));
    const cred = credenciaisSchema.parse(bruto);
    this.auth = new JWT({
      email: cred.client_email,
      key: cred.private_key,
      scopes: [opcoes.somenteLeitura ? ESCOPO_LEITURA : ESCOPO_ESCRITA],
    });
    this.base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(opcoes.planilhaId)}`;
    this.tentativas = opcoes.tentativas ?? 2;
  }

  private async pedir<T>(config: {
    url: string;
    method?: 'GET' | 'POST';
    data?: Record<string, unknown>;
  }): Promise<T> {
    for (let tentativa = 0; ; tentativa++) {
      try {
        const res = await this.auth.request<T>({ ...config, retry: false, timeout: 15_000 });
        return res.data;
      } catch (erro) {
        const e = classificar(erro);
        if (!temporario(e) || tentativa >= this.tentativas) throw e;
        await esperar(500 * 2 ** tentativa);
      }
    }
  }

  async listarAbas(): Promise<string[]> {
    const data = await this.pedir<{ sheets?: { properties?: { title?: string } }[] }>({
      url: `${this.base}?fields=sheets.properties.title`,
    });
    return (data.sheets ?? []).map((s) => s.properties?.title ?? '').filter((t) => t !== '');
  }

  async lerIntervalos(intervalos: readonly string[]): Promise<Grade[]> {
    if (intervalos.length === 0) return [];
    const qs = new URLSearchParams({
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING',
    });
    for (const i of intervalos) qs.append('ranges', i);
    const data = await this.pedir<{ valueRanges?: { values?: Celula[][] }[] }>({
      url: `${this.base}/values:batchGet?${qs.toString()}`,
    });
    return intervalos.map((_, i) => data.valueRanges?.[i]?.values ?? []);
  }

  /**
   * Escreve valores com `RAW`: o texto vai como texto puro, então algo como "=IMPORTXML(...)"
   * digitado por um jogador nunca vira fórmula.
   */
  async escreverCelulas(
    valores: readonly { intervalo: string; valor: string | number }[],
  ): Promise<void> {
    if (valores.length === 0) return;
    await this.pedir({
      url: `${this.base}/values:batchUpdate`,
      method: 'POST',
      data: {
        valueInputOption: 'RAW',
        data: valores.map((v) => ({ range: v.intervalo, values: [[v.valor]] })),
      },
    });
  }

  /** Copia a aba `modelo` para uma nova aba `titulo`, logo depois da última. */
  async duplicarAba(modelo: string, titulo: string): Promise<number> {
    const data = await this.pedir<{
      sheets?: { properties?: { title?: string; sheetId?: number } }[];
    }>({ url: `${this.base}?fields=sheets.properties(title,sheetId)` });
    const abas = data.sheets ?? [];
    const origem = abas.find((s) => s.properties?.title === modelo)?.properties?.sheetId;
    if (origem === undefined) {
      throw new ErroPlanilha('nao-encontrada', `A aba modelo "${modelo}" não existe na planilha.`);
    }
    const criada = await this.pedir<{
      replies?: { duplicateSheet?: { properties?: { sheetId?: number } } }[];
    }>({
      url: `${this.base}:batchUpdate`,
      method: 'POST',
      data: {
        requests: [
          {
            duplicateSheet: {
              sourceSheetId: origem,
              newSheetName: titulo,
              insertSheetIndex: abas.length,
            },
          },
        ],
      },
    });
    const id = criada.replies?.[0]?.duplicateSheet?.properties?.sheetId;
    if (id === undefined) {
      throw new ErroPlanilha('invalido', 'A planilha não confirmou a criação da aba.');
    }
    return id;
  }

  async apagarAba(id: number): Promise<void> {
    await this.pedir({
      url: `${this.base}:batchUpdate`,
      method: 'POST',
      data: { requests: [{ deleteSheet: { sheetId: id } }] },
    });
  }
}
